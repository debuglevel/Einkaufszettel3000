/**
 * Live sync over Trystero/WebRTC (SPEC §6.1, Phase 3).
 *
 * Protocol: when a peer joins, each side sends its version vector (`vv`); the
 * other side answers with the ops that are missing (`ops`). New local ops are
 * broadcast immediately. The room password is derived from the pairing secret,
 * so only paired devices can connect.
 */
import { joinRoom } from 'trystero'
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

export interface LiveSyncStatus {
  peers: number
  lastSyncAt: number | null
  error: string | null
  /** 'lokales Netz' | 'direkt' | 'TURN-Relay', null while unknown. */
  path: string | null
}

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
  const status: LiveSyncStatus = { peers: 0, lastSyncAt: null, error: null, path: null }
  let room: ReturnType<typeof joinRoom> | null = null
  let sendOps: (ops: WireOp[], target?: string) => Promise<void> = async () => {}
  let sendVector: (target?: string) => Promise<void> = async () => {}
  let queue: Promise<void> = Promise.resolve()

  const report = (): void => options.onStatus({ ...status })
  const peerIds = (): string[] => Object.keys(room?.getPeers() ?? {})
  const fail = (cause: unknown): void => {
    status.error = cause instanceof Error ? cause.message : String(cause)
    log.warn(status.error)
    report()
  }

  async function sendInChunks(ops: SignedOp[], target?: string): Promise<void> {
    for (let start = 0; start < ops.length; start += CHUNK_SIZE) {
      await sendOps(ops.slice(start, start + CHUNK_SIZE).map(toWire), target)
    }
    if (ops.length > 0) options.onDelivered?.(ops.filter((op) => op.pubkey === options.devicePub))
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
    if (fresh.length > 0) await options.repository.bulkPutOps(fresh)
    status.lastSyncAt = Date.now()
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
    sendOps = (ops, target) => opsAction.send(ops, target ? { target } : undefined)
    sendVector = async (target) => {
      const vector = versionVectorFromOps(await options.repository.getAllOps())
      await vectorAction.send(vector, target ? { target } : undefined)
    }
    opsAction.onMessage((data) => { ingest(data).catch(fail) })
    vectorAction.onMessage((data, { peerId }) => {
      const vector = vectorSchema.safeParse(data)
      if (!vector.success) return
      options.repository.getAllOps()
        .then((ops) => sendInChunks(missingOps(ops, vector.data), peerId))
        .catch(fail)
    })
    room.onPeerJoin(({ peerId }) => {
      log.info('peer connected')
      status.peers = peerIds().length
      status.error = null
      report()
      sendVector(peerId).then(() => updatePath(peerId)).catch(fail)
    })
    room.onPeerLeave(() => {
      log.info('connection lost')
      status.peers = peerIds().length
      if (status.peers === 0) status.path = null
      report()
    })
    room.onError((error) => {
      fail(error.code === 'peer-connect-failed'
        ? 'Direkte Verbindung fehlgeschlagen (TURN-Server prüfen)'
        : `${error.code}: ${error.message}`)
    })
  }

  /** Room changes run one after another so leave() and join() never overlap. */
  function enqueue(task: () => Promise<void> | void): Promise<void> {
    queue = queue.then(task).catch(fail)
    return queue
  }

  async function leave(): Promise<void> {
    await room?.leave()
    room = null
    status.peers = 0
    status.path = null
  }

  const reconnect = (): Promise<void> => enqueue(async () => {
    await leave()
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
