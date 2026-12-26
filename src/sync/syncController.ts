/**
 * App-wide owner of the single live sync instance: pairing secret (temporary,
 * SPEC §15), TURN setting, status subscription and op broadcasting.
 */
import { liveQuery } from 'dexie'
import { getAppDatabase } from '../data/appDatabase'
import { createOpsRepository } from '../data/opsRepository'
import { TEMPORARY_GROUP_ID } from '../data/temporaryGroup'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import type { SignedOp } from '../domain/types'
import { createLiveSync } from './liveSync'
import type { LiveSync, LiveSyncStatus, TurnConfig } from './liveSync'
import { derivePairingContext, parsePairSecret } from './pairing'

const channel = (): string => import.meta.env.VITE_CHANNEL ?? 'live'
const key = (name: string): string => `einkaufszettel3000.${channel()}.${name}`
const PENDING_CHAT_KEY = 'chat-pending-message-ids'

let sync: LiveSync | null = null
let starting: Promise<void> | null = null
let status: LiveSyncStatus = { peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [], peerDevices: [] }
const listeners = new Set<(status: LiveSyncStatus) => void>()

export function subscribeSyncStatus(listener: (status: LiveSyncStatus) => void): () => void {
  listeners.add(listener)
  listener(status)
  return () => { listeners.delete(listener) }
}

/** Current sync status snapshot for views that render it on demand (SPEC §8.9). */
export function getSyncStatus(): LiveSyncStatus {
  return status
}

function setStatus(next: LiveSyncStatus): void {
  status = next
  listeners.forEach((listener) => listener(next))
}

function pairSecret(): string {
  let secret = localStorage.getItem(key('pairSecret'))
  if (secret === null) {
    secret = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(key('pairSecret'), secret)
  }
  return secret
}

export const pairLink = (): string =>
  `${window.location.origin}${window.location.pathname}#/pair/${pairSecret()}`

export function loadTurn(): TurnConfig | undefined {
  try {
    const stored = JSON.parse(localStorage.getItem(key('turn')) ?? 'null') as TurnConfig | null
    return stored?.url ? stored : undefined
  } catch {
    return undefined
  }
}

export async function saveTurn(turn: TurnConfig): Promise<void> {
  localStorage.setItem(key('turn'), JSON.stringify(turn))
  await restartSync()
}

/** Takes over the secret of a `#/pair/<secret>` link and removes it from the address bar. */
export function consumePairFragment(): boolean {
  const secret = parsePairSecret(window.location.hash)
  if (secret === null) return false
  window.history.replaceState(null, '', window.location.pathname)
  const current = localStorage.getItem(key('pairSecret'))
  if (!/^[0-9a-f]{32}$/.test(secret) || secret === current) return false
  if (current !== null && !window.confirm('Dieses Gerät koppeln? Die Listen beider Geräte werden zusammengeführt.')) return false
  localStorage.setItem(key('pairSecret'), secret)
  return true
}

async function confirmDelivered(ops: SignedOp[]): Promise<void> {
  const ids = new Set(ops.flatMap((op) => {
    const body = JSON.parse(op.content) as { type: string; payload: { messageId?: string } }
    return body.type === 'chat.message' && body.payload.messageId ? [body.payload.messageId] : []
  }))
  if (ids.size === 0) return
  const database = getAppDatabase()
  await database.transaction('rw', database.meta, async () => {
    const pending = (await database.meta.get(PENDING_CHAT_KEY))?.value
    if (!Array.isArray(pending)) return
    await database.meta.put({ key: PENDING_CHAT_KEY, value: pending.filter((id) => !ids.has(id as string)) })
  })
}

async function create(): Promise<void> {
  const database = getAppDatabase()
  const repository = createOpsRepository(database)
  const device = await loadOrCreateDeviceIdentity(database)
  const context = await derivePairingContext(pairSecret())
  const relays = localStorage.getItem(key('relays'))
  sync = createLiveSync({
    repository,
    devicePub: device.devicePub,
    // Ops keep the constant group id so that existing local data stays valid.
    groupId: TEMPORARY_GROUP_ID,
    appId: `einkaufszettel3000-${channel()}`,
    roomId: context.roomId,
    roomPassword: context.roomPassword,
    turn: loadTurn(),
    relayUrls: relays ? (JSON.parse(relays) as string[]) : undefined,
    onStatus: setStatus,
    onDelivered: (ops) => { void confirmDelivered(ops) },
  })
}

export function startSync(): Promise<void> {
  if (starting !== null) return starting
  starting = create()
  const database = getAppDatabase()
  liveQuery(() => database.ops.toArray()).subscribe((ops) => { void sync?.publish(ops) })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void sync?.refresh()
  })
  window.addEventListener('online', () => { void sync?.reconnect() })
  window.addEventListener('hashchange', () => {
    if (consumePairFragment()) void restartSync()
  })
  return starting
}

export async function restartSync(): Promise<void> {
  await starting
  await sync?.stop()
  await create()
}

export const reconnectSync = async (): Promise<void> => { await sync?.reconnect() }

/** Version vector exchange with all connected peers ("Jetzt synchronisieren", SPEC §8.9). */
export const syncNow = async (): Promise<void> => { await sync?.refresh() }
