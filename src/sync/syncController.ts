/**
 * App-wide owner of the single live sync instance (TODO Task 2): the group
 * context (genesis id + epoch key, SPEC §5/§6) drives everything — ops,
 * control chain, live sync and the mailbox derivations. The temporary pairing
 * secret is gone.
 */
import { liveQuery } from 'dexie'
import { getAppDatabase } from '../data/appDatabase'
import { createOpsRepository } from '../data/opsRepository'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import type { SignedOp } from '../domain/types'
import type { ControlState } from '../domain/control'
import { emptyControlState } from '../domain/controlEvents'
import { canApplyOp } from '../domain/opPermissions'
import { createLiveSync } from './liveSync'
import type { LiveSync, LiveSyncStatus, TurnConfig } from './liveSync'
import { getOpsByGroup, loadControlChain, loadGroupContext, opGroupId } from './groupContext'
import { createControlRepository } from '../data/controlRepository'
import type { StoredInvite } from './joinFlow'
import { readStoredInvites, removeExpiredInvites, storeInvite, storeJoinRequest } from './joinFlow'
import { closeInviteRoom, openInviteRoom } from './inviteRoom'
import { createMailboxCoordinator } from './mailbox'
import type { MailboxCoordinator } from './mailbox'
import { loadOrCreateMailboxSigner } from '../crypto/mailboxKey'
import { validateOp } from '../domain/ops'
import type { OpBody } from '../domain/types'
import { createLogger } from '../lib/createLogger'
import { createActivityLogger } from './activityLogger'
import { parseControlBody } from '../domain/control'
import { foldOps } from '../domain/fold'

const mailboxLog = createLogger('relay')
const activityLog = createLogger('ops')
/** SPEC §6.2: at least four relays, configurable via the settings (§8.10). */
const DEFAULT_MAILBOX_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://nostr.mom',
]

const channel = (): string => import.meta.env.VITE_CHANNEL ?? 'live'
const key = (name: string): string => `einkaufszettel3000.${channel()}.${name}`
const PENDING_CHAT_KEY = 'chat-pending-message-ids'
const APP_ID = `einkaufszettel3000-${channel()}`

let sync: LiveSync | null = null
let mailbox: MailboxCoordinator | null = null
let starting: Promise<void> | null = null
let currentGroupId: string | null = null
interface LiveQuerySubscription { unsubscribe(): void }
let opsSubscription: LiveQuerySubscription | null = null
let controlSubscription: LiveQuerySubscription | null = null
let metaSubscription: LiveQuerySubscription | null = null
let controlState: ControlState = emptyControlState()
let controlHead: string | null = null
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

/** Human-readable activity log (SPEC §13); survives sync restarts. */
const activityLogger = createActivityLogger(activityLog, {
  memberName: (memberId) => controlState.members[memberId]?.name ?? null,
  memberNameForDevice: (devicePub) => {
    const deviceEntry = controlState.devices[devicePub]
    if (deviceEntry === undefined) return null
    return controlState.members[deviceEntry.memberId]?.name ?? null
  },
})

/** The configured signalling relays, or undefined for the Trystero defaults. */
export function getConfiguredRelayUrls(): string[] | undefined {
  try {
    const stored = localStorage.getItem(key('relays'))
    return stored === null ? undefined : (JSON.parse(stored) as string[])
  } catch {
    return undefined
  }
}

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

/** Applies ops received from the mailbox (validated and permission-checked). */
async function ingestExternalOps(ops: SignedOp[], groupId: string): Promise<void> {
  const database = getAppDatabase()
  const repository = createOpsRepository(database)
  const known = new Set((await getOpsByGroup(database, groupId)).map((op) => op.id))
  const fresh = ops.filter((op) => {
    if (known.has(op.id)) return false
    const result = validateOp(op, groupId, Date.now())
    if (!(result.ok || result.reason === 'too-far-in-future')) return false
    try {
      const body = JSON.parse(op.content) as OpBody
      if (!canApplyOp(controlState, op.pubkey, body)) return false
    } catch {
      return false
    }
    return true
  })
  if (fresh.length > 0) await repository.bulkPutOps(fresh)
}

async function loadControlState(): Promise<void> {
  const chain = await loadControlChain(getAppDatabase())
  controlState = chain.state
  controlHead = chain.headEventId
}

/** Invite rooms: one Trystero room per known invite secret (SPEC §7.3). */
const inviteRoomHandles = new Map<string, { secretHex: string }>()

async function refreshInviteRooms(): Promise<void> {
  const database = getAppDatabase()
  await removeExpiredInvites(database)
  const invites = await readStoredInvites(database)
  const active = new Set(invites.map((invite) => invite.inviteId))
  for (const invite of invites) {
    if (inviteRoomHandles.has(invite.inviteId)) continue
    await openInviteRoom({
      secretHex: invite.secretHex,
      appId: APP_ID,
      relayUrls: getConfiguredRelayUrls(),
      onRequest: (request, peerId) => {
        activityLogger.logJoinRequest(request.deviceName)
        void storeJoinRequest(getAppDatabase(), invite.inviteId, request, peerId).catch(() => {})
      },
    })
    inviteRoomHandles.set(invite.inviteId, { secretHex: invite.secretHex })
  }
  for (const [inviteId, handle] of inviteRoomHandles) {
    if (!active.has(inviteId)) {
      await closeInviteRoom(handle.secretHex)
      inviteRoomHandles.delete(inviteId)
    }
  }
}

/** Delivers a welcome to a joiner inside the invite room (SPEC §7.4). */
export async function sendWelcomeOverInvite(
  inviteId: string,
  targetPeerId: string,
  envelope: { approverDevicePub: string; ciphertext: string },
): Promise<void> {
  const database = getAppDatabase()
  const invite = (await readStoredInvites(database)).find((entry) => entry.inviteId === inviteId)
  if (invite === undefined) {
    throw new Error('Die Einladung wurde nicht gefunden.')
  }
  const handle = await openInviteRoom({
    secretHex: invite.secretHex,
    appId: APP_ID,
    relayUrls: getConfiguredRelayUrls(),
    onRequest: (request, peerId) => {
      activityLogger.logJoinRequest(request.deviceName)
      void storeJoinRequest(database, inviteId, request, peerId).catch(() => {})
    },
  })
  await handle.sendWelcome(targetPeerId, envelope)
}

/** Shares our active invite secrets with all verified members (SPEC §7.3). */
export async function broadcastInvites(): Promise<void> {
  // Registers the invite room locally first so join requests are received.
  await refreshInviteRooms()
  await sync?.sendInvitesNow()
}

async function create(): Promise<void> {
  const database = getAppDatabase()
  const repository = createOpsRepository(database)
  const device = await loadOrCreateDeviceIdentity(database)
  const context = await loadGroupContext(database).catch((cause: unknown) => {
    // The control chain can exist a moment before its epoch key is stored
    // (first genesis): treat as “not ready yet”; the meta watch restarts sync.
    mailboxLog.debug(`group context not ready: ${String(cause)}`)
    return null
  })
  if (context === null) {
    // No group yet: live sync starts as soon as one appears (see liveQuery).
    sync = null
    currentGroupId = null
    return
  }
  currentGroupId = context.groupId
  await loadControlState()
  // Seed the activity logger with the current names so new ops can be described.
  const groupState = foldOps(
    await getOpsByGroup(database, context.groupId),
    context.groupId,
    Date.now(),
    controlState,
  ).state
  activityLogger.seed(
    Object.fromEntries(Object.entries(groupState.items).map(([itemId, item]) => [itemId, item.name])),
    { ...groupState.deviceNames },
  )
  const controlRepository = createControlRepository(database)
  sync = createLiveSync({
    repository,
    devicePub: device.devicePub,
    deviceSecretKey: device.secretKey,
    groupId: context.groupId,
    appId: APP_ID,
    roomId: context.derivations.roomId,
    roomPassword: context.derivations.roomPassword,
    turn: loadTurn(),
    relayUrls: getConfiguredRelayUrls(),
    onStatus: setStatus,
    onDelivered: (ops) => { void confirmDelivered(ops) },
    getGroupOps: () => getOpsByGroup(database, context.groupId),
    getControlEntries: () => controlRepository.getAllControlEntries(),
    onControlEntries: async (entries) => {
      await controlRepository.bulkPutControlEntries(entries)
      await loadControlState()
    },
    getControlHead: () => controlHead,
    isDeviceAuthorised: (devicePub) => controlState.devices[devicePub] !== undefined,
    isOpAllowed: (opBody, signerDevicePub) => canApplyOp(controlState, signerDevicePub, opBody),
    getActiveInvites: async () => await readStoredInvites(database),
    onActiveInvites: async (invites) => {
      for (const invite of invites) {
        await storeInvite(database, invite as StoredInvite).catch(() => {})
      }
      await refreshInviteRooms()
    },
  })
  await refreshInviteRooms()

  // Store-and-forward mailbox (SPEC §6.2): publish own ops + control entries,
  // read and subscribe. Control entries are merged before the ops.
  const signerSecretKey = await loadOrCreateMailboxSigner(database, context.groupId)
  mailbox = createMailboxCoordinator({
    database,
    signerSecretKey,
    groupId: context.groupId,
    payloadKey: context.derivations.payloadKey,
    mailboxTopic: context.derivations.mailboxTopic,
    relayUrls: getConfiguredRelayUrls() ?? DEFAULT_MAILBOX_RELAYS,
    getOwnOps: async () =>
      (await getOpsByGroup(database, context.groupId)).filter((op) => op.pubkey === device.devicePub),
    getControlEntries: () => controlRepository.getAllControlEntries(),
    onControlEntries: async (entries) => {
      await controlRepository.bulkPutControlEntries(entries)
      await loadControlState()
    },
    onOps: (ops) => ingestExternalOps(ops, context.groupId),
    onOpsConfirmed: (ops) => { void confirmDelivered(ops) },
    onLog: (message) => { mailboxLog.debug(message) },
  })
  await mailbox.start().catch((cause: unknown) => {
    mailboxLog.warn(`mailbox start failed: ${String(cause)}`)
  })
}

export function startSync(): Promise<void> {
  if (starting !== null) return starting
  starting = create()
  const database = getAppDatabase()
  opsSubscription = liveQuery(() => database.ops.toArray()).subscribe((ops) => {
    if (currentGroupId === null) return
    const groupOps = ops.filter((op) => opGroupId(op) === currentGroupId)
    activityLogger.observeOps(groupOps.flatMap((op) => {
      try {
        return [{ id: op.id, pubkey: op.pubkey, body: JSON.parse(op.content) as OpBody }]
      } catch {
        return []
      }
    }))
    void sync?.publish(groupOps)
    mailbox?.schedulePublish()
  })
  // When a group appears (first genesis) or control entries arrive, restart so
  // the transport and the authorisation state follow the control chain.
  controlSubscription = liveQuery(() => database.control.toArray()).subscribe((entries) => {
    void (async () => {
      activityLogger.observeControlEntries(entries.flatMap((entry) => {
        const body = parseControlBody(entry.content)
        return body === null ? [] : [{ id: entry.id, pubkey: entry.pubkey, body }]
      }))
      await loadControlState()
      mailbox?.schedulePublish()
      await maybeRestartSync()
    })()
  })
  // The epoch key is written to meta right after a genesis; without watching
  // meta, sync would never start for a freshly created group.
  metaSubscription = liveQuery(() => database.meta.toArray()).subscribe(() => {
    void maybeRestartSync()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void sync?.refresh()
      void mailbox?.publishNow().catch(() => {})
    } else {
      // Flush the mailbox when the app goes to the background (SPEC §6.2).
      void mailbox?.publishNow().catch(() => {})
    }
  })
  window.addEventListener('online', () => { void sync?.reconnect() })
  return starting
}

/** Publishes all own ops + control entries; throws when no relay accepted them (destructive flows). */
export async function publishMailboxNow(): Promise<void> {
  await starting
  if (mailbox === null) {
    throw new Error('Die Synchronisierung ist nicht aktiv.')
  }
  await mailbox.publishNowStrict()
}

/** Serializes restarts: concurrent create() calls would interleave transports. */
let restartChain: Promise<void> = Promise.resolve()

function queueRestart(): Promise<void> {
  const next = restartChain.then(() => restartSync())
  restartChain = next.catch(() => {})
  return next
}

/** Restarts sync when a group context exists but is not being synced yet. */
async function maybeRestartSync(): Promise<void> {
  const context = await loadGroupContext(getAppDatabase()).catch(() => null)
  if (context === null) return
  if (sync !== null && currentGroupId === context.groupId) return
  await queueRestart()
}

/** Stops everything (transports and watches) — used before a device wipe. */
export async function stopSync(): Promise<void> {
  await starting?.catch(() => {})
  opsSubscription?.unsubscribe()
  opsSubscription = null
  controlSubscription?.unsubscribe()
  controlSubscription = null
  metaSubscription?.unsubscribe()
  metaSubscription = null
  await sync?.stop()
  sync = null
  await mailbox?.stop()
  mailbox = null
  currentGroupId = null
}

export async function restartSync(): Promise<void> {
  await starting
  await sync?.stop()
  sync = null
  await mailbox?.stop()
  mailbox = null
  await create()
}

export const reconnectSync = async (): Promise<void> => { await sync?.reconnect() }

/** Version vector exchange with all connected peers ("Jetzt synchronisieren", SPEC §8.9). */
export const syncNow = async (): Promise<void> => { await sync?.refresh() }
