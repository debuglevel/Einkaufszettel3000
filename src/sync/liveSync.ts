/**
 * Live sync over Trystero/WebRTC (SPEC §6.1, Phase 3).
 *
 * Protocol: when a peer joins, each side sends its version vector (`vv`); the
 * other side answers with the ops that are missing (`ops`). New local ops are
 * broadcast immediately. The room password is derived from the pairing secret,
 * so only paired devices can connect.
 */
import { clearUserIdentity, getRelaySockets, joinRoom } from 'trystero'
import { z } from 'zod'
import { validateOp } from '../domain/ops'
import type { SignedOp } from '../domain/types'
import type { OpsRepository } from '../data/opsRepository'
import { missingOps, versionVectorFromOps } from './versionVector'
import { createLogger } from '../lib/createLogger'

const log = createLogger('p2p')
const CHUNK_SIZE = 100

const wireOpSchema = z.object({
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

/**
 * Interim peer identity announcement (SPEC §6.1 names this message `hello`).
 * It is display-only for now; Task 2 replaces it with the signed
 * `hello {roomId, peerId, devicePub, controlHead}` and drops unauthorised peers.
 */
const helloSchema = z.object({ devicePub: z.string().regex(/^[0-9a-f]{64}$/) })

export type RelaySocketState = 'connecting' | 'open' | 'closing' | 'closed'

export interface RelayState {
  url: string
  state: RelaySocketState
}

export interface PeerDevice {
  peerId: string
  /** Device public key announced via the `hello` action; null until received. */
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
  groupId: string
  appId: string
  roomId: string
  roomPassword: string
  turn?: TurnConfig
  relayUrls?: string[]
  onStatus: (status: LiveSyncStatus) => void
  /** Own ops that were handed to at least one peer. */
  onDelivered?: (ops: SignedOp[]) => void
  join?: typeof joinRoom
  /** Trystero signalling sockets; overridable for tests. */
  relaySockets?: () => Record<string, WebSocket>
}

export interface LiveSync {
  /** Sends ops that did not come from a peer and were not broadcast yet. */
  publish(ops: SignedOp[]): Promise<void>
  /** Asks connected peers for anything we are missing, or rejoins if alone. */
  refresh(): Promise<void>
  reconnect(): Promise<void>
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
  let queue: Promise<void> = Promise.resolve()
  let relayTimer: ReturnType<typeof setInterval> | null = null
  let reconnectRetries = 0
  /** Announced device keys by Trystero peer id (SPEC §8.9 peer list). */
  const peerIdentities = new Map<string, string>()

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
    const parsed = z.array(wireOpSchema).safeParse(data)
    if (!parsed.success) return
    const known = new Set((await options.repository.getAllOps()).map((op) => op.id))
    const fresh = parsed.data.filter((op) => {
      if (known.has(op.id)) return false
      const result = validateOp(op, options.groupId, Date.now())
      // Future ops are stored but not applied yet (SPEC §4.1).
      return result.ok || result.reason === 'too-far-in-future'
    })
    fresh.forEach((op) => broadcast.add(op.id))
    if (fresh.length > 0) {
      await options.repository.bulkPutOps(fresh)
      // Only a real data exchange counts as a sync (SPEC §8.9 "last sync time").
      status.lastSyncAt = Date.now()
    }
    log.info(`sync: ${fresh.length} new ops received`)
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
    const helloAction = room.makeAction<{ devicePub: string }>('hello')
    sendOps = (ops, target) => opsAction.send(ops, target ? { target } : undefined)
    sendVector = async (target) => {
      const vector = versionVectorFromOps(await options.repository.getAllOps())
      await vectorAction.send(vector, target ? { target } : undefined)
    }
    sendHello = async (target) => {
      await helloAction.send({ devicePub: options.devicePub }, { target })
    }
    opsAction.onMessage((data) => { ingest(data).catch(fail) })
    vectorAction.onMessage((data, { peerId }) => {
      const vector = vectorSchema.safeParse(data)
      if (!vector.success) return
      options.repository.getAllOps()
        .then((ops) => sendInChunks(missingOps(ops, vector.data), peerId))
        .catch(fail)
    })
    helloAction.onMessage((data, { peerId }) => {
      const hello = helloSchema.safeParse(data)
      if (!hello.success) return
      peerIdentities.set(peerId, hello.data.devicePub)
      rebuildPeerDevices()
    })
    room.onPeerJoin(({ peerId }) => {
      log.info('peer connected')
      reconnectRetries = 0
      status.peers = peerIds().length
      status.error = null
      report()
      rebuildPeerDevices()
      sendHello(peerId).catch(fail)
      sendVector(peerId).then(() => updatePath(peerId)).catch(fail)
    })
    room.onPeerLeave(({ peerId }) => {
      log.info('connection lost')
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
      const fresh = ops.filter((op) => !broadcast.has(op.id))
      fresh.forEach((op) => broadcast.add(op.id))
      // Without peers there is nothing to send: the vector exchange covers it on join.
      if (peerIds().length > 0) await sendInChunks(fresh).catch(fail)
    },
    refresh: () => (peerIds().length > 0 ? sendVector().catch(fail) : reconnect()),
    reconnect,
    stop: () => enqueue(leave),
  }
}
