/**
 * Live sync over Trystero/WebRTC (SPEC §6.1, TODO Task 2).
 *
 * Protocol: on peer join each side sends a signed `hello` (§6.1). Only devices
 * that are authorised by the control chain are answered: after verification
 * both sides exchange their control chains (`ctrl`), their active invite
 * secrets (`invites`) and their version vectors (`vv`), and missing ops are
 * pulled. Incoming ops are validated and permission-checked against the
 * control state before they are stored.
 */
import { clearUserIdentity, getRelaySockets, joinRoom } from 'trystero'
import { finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { z } from 'zod'
import { validateOp } from '../domain/ops'
import type { SignedOp, OpBody } from '../domain/types'
import type { OpsRepository } from '../data/opsRepository'
import { missingOps, versionVectorFromOps } from './versionVector'
import { createLogger } from '../lib/createLogger'

const log = createLogger('p2p')
const CHUNK_SIZE = 100
const HELLO_KIND = 9902

const wireEventSchema = z.object({
  id: z.string(),
  pubkey: z.string(),
  created_at: z.number(),
  kind: z.number(),
  tags: z.array(z.array(z.string())),
  content: z.string(),
  sig: z.string(),
})
type WireOp = { id: string; pubkey: string; created_at: number; kind: number; tags: string[][]; content: string; sig: string }
const vectorSchema = z.record(z.string(), z.number().int().nonnegative())
const storedInviteSchema = z.object({
  inviteId: z.string().regex(/^[0-9a-f]{64}$/),
  secretHex: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(['device', 'person']),
  expiresAt: z.number().int().positive(),
})

export type RelaySocketState = 'connecting' | 'open' | 'closing' | 'closed'

export interface RelayState {
  url: string
  state: RelaySocketState
}

interface StoredInviteWire {
  inviteId: string
  secretHex: string
  kind: 'device' | 'person'
  expiresAt: number
}

export interface PeerDevice {
  peerId: string
  /** Device public key announced via the signed `hello`; null until received. */
  devicePub: string | null
}

export interface LiveSyncStatus {
  peers: number
  /** Time of the last real data exchange (ops sent or received), null = none yet. */
  lastSyncAt: number | null
  error: string | null
  /** 'lokales Netz' | 'direkt' | 'TURN-Relay', null while unknown. */
  path: string | null
  /** Signalling relays of the Trystero room with their socket state (SPEC §8.9). */
  relayStates: RelayState[]
  /** Connected room peers with the device key announced via `hello` (SPEC §8.9). */
  peerDevices: PeerDevice[]
}

const RELAY_READY_STATE: Record<number, RelaySocketState> = {
  0: 'connecting',
  1: 'open',
  2: 'closing',
  3: 'closed',
}

/** Maps the `getRelaySockets()` result of Trystero to plain status entries. */
export function collectRelayStates(sockets: Record<string, WebSocket>): RelayState[] {
  return Object.entries(sockets).map(([url, socket]) => ({
    url,
    state: RELAY_READY_STATE[socket.readyState] ?? 'closed',
  }))
}

const RELAY_POLL_INTERVAL_MS = 2000
const RECONNECT_DELAY_MS = 500
const MAX_CONNECT_RETRIES = 3

export interface TurnConfig { url: string; user: string; password: string }

export interface LiveSyncOptions {
  repository: OpsRepository
  devicePub: string
  /** Signs the §6.1 hello; never leaves the device. */
  deviceSecretKey: Uint8Array
  /** Group id = genesis event id of the control chain (TODO Task 2). */
  groupId: string
  appId: string
  roomId: string
  roomPassword: string
  turn?: TurnConfig
  relayUrls?: string[]
  onStatus: (status: LiveSyncStatus) => void
  /** Own ops that were handed to at least one peer. */
  onDelivered?: (ops: SignedOp[]) => void
  /** Ops of the current group only (SPEC §5). */
  getGroupOps: () => Promise<SignedOp[]>
  /** Our signed control chain entries (SPEC §5.2). */
  getControlEntries?: () => Promise<Event[]>
  /** Persists control entries received from a verified peer. */
  onControlEntries?: (entries: Event[]) => Promise<void>
  /** Current control-chain head id for the §6.1 hello. */
  getControlHead?: () => string | null
  /** True when the device key is a current member device (§6.1 authorisation). */
  isDeviceAuthorised?: (devicePub: string) => boolean
  /** Permission check for incoming data ops (SPEC §5.3). */
  isOpAllowed?: (opBody: OpBody, signerDevicePub: string) => boolean
  /** Active invite secrets to share with verified members (SPEC §7.3). */
  getActiveInvites?: () => Promise<unknown[]>
  /** Stores invite secrets received from verified members. */
  onActiveInvites?: (invites: unknown[]) => Promise<void>
  /** Trystero signalling sockets; overridable for tests. */
  relaySockets?: () => Record<string, WebSocket>
  join?: typeof joinRoom
}

export interface LiveSync {
  /** Sends ops that did not come from a peer and were not broadcast yet. */
  publish(ops: SignedOp[]): Promise<void>
  /** Asks connected peers for anything we are missing, or rejoins if alone. */
  refresh(): Promise<void>
  reconnect(): Promise<void>
  /** Sends our active invite secrets to all verified peers (SPEC §7.3). */
  sendInvitesNow(): Promise<void>
  stop(): Promise<void>
}

const toWire = (op: SignedOp): WireOp => ({
  id: op.id, pubkey: op.pubkey, created_at: op.created_at, kind: op.kind,
  tags: op.tags, content: op.content, sig: op.sig,
})

export function createLiveSync(options: LiveSyncOptions): LiveSync {
  const join = options.join ?? joinRoom
  const broadcast = new Set<string>()
  const status: LiveSyncStatus = { peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [], peerDevices: [] }
  let room: ReturnType<typeof joinRoom> | null = null
  let sendOps: (ops: WireOp[], target?: string) => Promise<void> = async () => {}
  let sendVector: (target?: string) => Promise<void> = async () => {}
  let sendHello: (target: string) => Promise<void> = async () => {}
  let sendCtrl: (target: string) => Promise<void> = async () => {}
  let sendInvites: (target?: string) => Promise<void> = async () => {}
  let queue: Promise<void> = Promise.resolve()
  let relayTimer: ReturnType<typeof setInterval> | null = null
  let reconnectRetries = 0
  /** Device keys announced by peers (SPEC §8.9 peer list). */
  const peerIdentities = new Map<string, string>()
  /** Ops published while no peer was verified; flushed on the next verification. */
  const pendingUnsent = new Set<string>()
  /** Peers whose signed hello verified against the control chain (§6.1). */
  const verifiedPeers = new Set<string>()

  const readRelaySockets = options.relaySockets ?? getRelaySockets

  const report = (): void => options.onStatus({ ...status })
  const peerIds = (): string[] => Object.keys(room?.getPeers() ?? {}).sort()
  const fail = (cause: unknown): void => {
    status.error = cause instanceof Error ? cause.message : String(cause)
    log.warn(status.error)
    report()
  }

  /** Rebuilds the status peer list from the current room peers and announced identities. */
  function rebuildPeerDevices(): void {
    const entries = peerIds().map((peerId) => ({ peerId, devicePub: peerIdentities.get(peerId) ?? null }))
    const next = JSON.stringify(entries)
    if (next === JSON.stringify(status.peerDevices)) return
    status.peerDevices = entries
    report()
  }

  async function buildHelloEvent(): Promise<Event> {
    const content = JSON.stringify({ roomId: options.roomId, controlHead: options.getControlHead?.() ?? null })
    return finalizeEvent(
      { kind: HELLO_KIND, tags: [], content, created_at: Math.floor(Date.now() / 1000) },
      options.deviceSecretKey,
    )
  }

  /** Reads the Trystero signalling sockets so the Technik view can show them (SPEC §8.9). */
  function refreshRelayStates(): void {
    let next: RelayState[] = []
    try {
      next = collectRelayStates(readRelaySockets())
    } catch {
      next = []
    }
    if (JSON.stringify(next) === JSON.stringify(status.relayStates)) return
    status.relayStates = next
    report()
  }

  function startRelayPolling(): void {
    if (relayTimer !== null) clearInterval(relayTimer)
    refreshRelayStates()
    relayTimer = setInterval(refreshRelayStates, RELAY_POLL_INTERVAL_MS)
  }

  function stopRelayPolling(): void {
    if (relayTimer !== null) clearInterval(relayTimer)
    relayTimer = null
  }

  async function sendInChunks(ops: SignedOp[], target?: string): Promise<void> {
    for (let start = 0; start < ops.length; start += CHUNK_SIZE) {
      await sendOps(ops.slice(start, start + CHUNK_SIZE).map(toWire), target)
    }
    if (ops.length > 0) {
      status.lastSyncAt = Date.now()
      report()
      options.onDelivered?.(ops.filter((op) => op.pubkey === options.devicePub))
    }
  }

  async function ingest(data: unknown): Promise<void> {
    const parsed = z.array(wireEventSchema).safeParse(data)
    if (!parsed.success) return
    const known = new Set((await options.getGroupOps()).map((op) => op.id))
    const fresh: SignedOp[] = []
    for (const op of parsed.data) {
      if (known.has(op.id)) continue
      const result = validateOp(op as unknown as SignedOp, options.groupId, Date.now())
      // Future ops are stored but not applied yet (SPEC §4.1).
      if (!(result.ok || result.reason === 'too-far-in-future')) continue
      if (options.isOpAllowed !== undefined) {
        try {
          const body = JSON.parse(op.content) as OpBody
          if (!options.isOpAllowed(body, op.pubkey)) {
            log.warn(`op ${op.id.slice(0, 8)} not allowed for this device`)
            continue
          }
        } catch {
          continue
        }
      }
      fresh.push(op as unknown as SignedOp)
    }
    fresh.forEach((op) => broadcast.add(op.id))
    if (fresh.length > 0) {
      await options.repository.bulkPutOps(fresh)
      // Only a real data exchange counts as a sync (SPEC §8.9 "last sync time").
      status.lastSyncAt = Date.now()
    }
    log.info(`sync finished: ${fresh.length} new ops received`)
    report()
  }

  async function updatePath(peerId: string): Promise<void> {
    const connection = room?.getPeers()[peerId]?.connection
    if (!connection) return
    const stats = await connection.getStats()
    const types: string[] = []
    stats.forEach((entry) => {
      if (entry.type !== 'candidate-pair' || !entry.nominated || entry.state !== 'succeeded') return
      types.push(stats.get(entry.localCandidateId)?.candidateType, stats.get(entry.remoteCandidateId)?.candidateType)
    })
    if (types.length === 0) return
    status.path = types.includes('relay') ? 'TURN-Relay' : types.every((t) => t === 'host') ? 'lokales Netz' : 'direkt'
    report()
  }

  function connect(): void {
    const turn = options.turn
    room = join({
      appId: options.appId,
      password: options.roomPassword,
      ...(turn ? { turnConfig: [{ urls: turn.url, username: turn.user, credential: turn.password }] } : {}),
      ...(options.relayUrls ? { relayConfig: { urls: options.relayUrls } } : {}),
    }, options.roomId)

    const opsAction = room.makeAction<WireOp[]>('ops')
    const vectorAction = room.makeAction<Record<string, number>>('vv')
    const helloAction = room.makeAction<WireOp>('hello')
    const ctrlAction = room.makeAction<WireOp[]>('ctrl')
    const invitesAction = room.makeAction<StoredInviteWire[]>('invites')
    sendOps = (ops, target) => opsAction.send(ops, target ? { target } : undefined)
    sendVector = async (target) => {
      const vector = versionVectorFromOps(await options.getGroupOps())
      await vectorAction.send(vector, target ? { target } : undefined)
    }
    sendHello = async (target) => {
      const event = await buildHelloEvent()
      await helloAction.send({ id: event.id, pubkey: event.pubkey, created_at: event.created_at, kind: event.kind, tags: event.tags, content: event.content, sig: event.sig }, { target })
    }
    sendCtrl = async (target) => {
      if (options.getControlEntries === undefined) return
      const entries = await options.getControlEntries()
      await ctrlAction.send(entries.map((entry) => ({ ...entry })), target ? { target } : undefined)
    }
    sendInvites = async (target) => {
      if (options.getActiveInvites === undefined) return
      const invites = await options.getActiveInvites()
      await invitesAction.send(invites.map((invite) => ({ ...(invite as StoredInviteWire) })), target ? { target } : undefined)
    }
    opsAction.onMessage((data, context) => {
      if (!verifiedPeers.has(context.peerId)) return
      ingest(data).catch(fail)
    })
    vectorAction.onMessage((data, context) => {
      if (!verifiedPeers.has(context.peerId)) return
      const vector = vectorSchema.safeParse(data)
      if (!vector.success) return
      options.getGroupOps()
        .then((ops) => sendInChunks(missingOps(ops, vector.data), context.peerId))
        .catch(fail)
    })
    helloAction.onMessage((data, context) => {
      void (async () => {
      const event = wireEventSchema.safeParse(data)
      if (!event.success) return
      const freshEvent: Event = {
        kind: event.data.kind,
        tags: event.data.tags,
        content: event.data.content,
        created_at: event.data.created_at,
        pubkey: event.data.pubkey,
        id: event.data.id,
        sig: event.data.sig,
      }
      if (freshEvent.kind !== HELLO_KIND || !verifyEvent(freshEvent)) return
      let body: { roomId?: string }
      try {
        body = JSON.parse(freshEvent.content) as { roomId?: string }
      } catch {
        return
      }
      if (body.roomId !== options.roomId) return
      if (options.isDeviceAuthorised !== undefined && !options.isDeviceAuthorised(freshEvent.pubkey)) {
        log.warn('unauthorised device ignored')
        return
      }
      verifiedPeers.add(context.peerId)
      peerIdentities.set(context.peerId, freshEvent.pubkey)
      status.error = null
      rebuildPeerDevices()
      // Ops created while no peer was verified are delivered now.
      if (pendingUnsent.size > 0) {
        const unsent = await options.getGroupOps()
        const toSend = unsent.filter((op) => pendingUnsent.has(op.id))
        toSend.forEach((op) => pendingUnsent.delete(op.id))
        await sendInChunks(toSend, context.peerId)
      }
      sendCtrl(context.peerId).catch(fail)
      sendVector(context.peerId).then(() => updatePath(context.peerId)).catch(fail)
      sendInvites(context.peerId).catch(fail)
      })().catch(fail)
    })
    ctrlAction.onMessage((data, context) => {
      if (!verifiedPeers.has(context.peerId)) return
      const entries = z.array(wireEventSchema).safeParse(data)
      if (!entries.success) return
      const control = entries.data.map((entry) => entry as unknown as Event)
      void options.onControlEntries?.(control).catch(fail)
    })
    invitesAction.onMessage((data, context) => {
      if (!verifiedPeers.has(context.peerId)) return
      const invites = z.array(storedInviteSchema).safeParse(data)
      if (!invites.success) return
      void options.onActiveInvites?.(invites.data).catch(fail)
    })
    room.onPeerJoin(({ peerId }) => {
      log.info('peer connected')
      reconnectRetries = 0
      status.peers = peerIds().length
      status.error = null
      report()
      rebuildPeerDevices()
      // §6.1: hello first; ops, control chain and invites follow after verification.
      sendHello(peerId).catch(fail)
    })
    room.onPeerLeave(({ peerId }) => {
      log.info('connection lost')
      verifiedPeers.delete(peerId)
      peerIdentities.delete(peerId)
      status.peers = peerIds().length
      if (status.peers === 0) status.path = null
      rebuildPeerDevices()
    })
    room.onError((error) => {
      if (error.code === 'peer-connect-failed' && reconnectRetries < MAX_CONNECT_RETRIES) {
        // A fresh announcement after a reconnect can race with the peer's old
        // room state; joining again with a fresh session usually fixes it.
        reconnectRetries += 1
        log.warn('peer connection failed, joining again')
        status.error = null
        report()
        void reconnect()
        return
      }
      fail(error.code === 'peer-connect-failed'
        ? 'Direkte Verbindung fehlgeschlagen (TURN-Server prüfen)'
        : `${error.code}: ${error.message}`)
    })
    startRelayPolling()
  }

  /** Room changes run one after another so leave() and join() never overlap. */
  function enqueue(task: () => Promise<void> | void): Promise<void> {
    queue = queue.then(task).catch(fail)
    return queue
  }

  async function leave(): Promise<void> {
    stopRelayPolling()
    await room?.leave()
    room = null
    verifiedPeers.clear()
    peerIdentities.clear()
    status.peers = 0
    status.path = null
    status.relayStates = []
    status.peerDevices = []
  }

  const reconnect = (): Promise<void> => enqueue(async () => {
    await leave()
    // A fresh Trystero user identity makes the rejoin deterministic: peers see
    // a new peer instead of mixing their old session state into the new
    // handshake (the app identifies devices by op signatures, not peer ids).
    await clearUserIdentity(options.appId).catch(() => undefined)
    // Let the old room's signalling teardown (leave flush, relay batcher
    // removal) settle before joining again.
    await new Promise((resolve) => { setTimeout(resolve, RECONNECT_DELAY_MS) })
    status.error = null
    connect()
    report()
  })

  void enqueue(() => { connect(); report() })

  return {
    publish: async (ops) => {
      // SPEC §6.2: a device publishes only its own ops — ops that arrived via
      // the mailbox or a peer must not be echoed back into the room.
      const fresh = ops.filter((op) => op.pubkey === options.devicePub && !broadcast.has(op.id))
      fresh.forEach((op) => broadcast.add(op.id))
      if (verifiedPeers.size > 0) {
        await sendInChunks(fresh).catch(fail)
      } else {
        // No verified peer yet: buffered and flushed on the next verification.
        fresh.forEach((op) => pendingUnsent.add(op.id))
      }
    },
    refresh: () => (verifiedPeers.size > 0 ? sendVector().catch(fail) : reconnect()),
    reconnect,
    sendInvitesNow: () => sendInvites().catch(fail),
    stop: () => enqueue(leave),
  }
}
