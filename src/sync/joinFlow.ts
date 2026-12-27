/**
 * Group sharing / joining flow (SPEC §7, TODO Task 2).
 *
 * Inviter: `createInvite` appends an `invite.create` control entry whose id is
 * the hash of a random invite **secret**; the join link contains only
 * `{groupId, secret, kind, expiresAt}` — never the epoch key (§7).
 *
 * Transport: request and welcome travel over the Trystero invite room derived
 * from the secret (`inviteRoom.ts`); the local queue of `joinQueue.ts` is
 * replaced by network messages. Every member receives the invite secret over
 * the main room, so approval can happen on any member device, later.
 *
 * Joiner: verifies the welcome (genesis id must equal the link's `groupId`,
 * §7.5) and imports chain + epoch key, becoming a member.
 */

import { z } from 'zod'
import type { AppDatabase } from '../data/db'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import { generateRandomSecret, loadEpochKeyForGroup, storeEpochKeyForGroup } from '../crypto/groupKeys'
import { bytesToHex, hexToBytes } from '../lib/hex'
import { sha256Hex } from '../lib/sha256'
import { createControlRepository } from '../data/controlRepository'
import { createOpsRepository } from '../data/opsRepository'
import { buildJoinLink, confirmationCode } from './join'
import type { JoinPayload } from './join'
import { joinRequestSchema } from './inviteRoom'
import type { JoinRequestPayload } from './inviteRoom'
import { appendControlPayload, loadControlChain } from './groupContext'
import type { ControlChainResult, SignedControlEvent } from '../domain/controlEvents'
import type { ControlPayload } from '../domain/control'

const INVITES_KEY = 'invites'
const JOIN_REQUESTS_KEY_PREFIX = 'join-requests:'
const CURRENT_GROUP_KEY = 'current-group-id'
const INVITE_TTL_DAYS = 7
const PERSON_INVITE_MAX_USES = 20
const DEVICE_INVITE_MAX_USES = 1

const storedRequestSchema = joinRequestSchema.extend({
  /** Trystero peer id of the joiner inside the invite room (for the welcome). */
  peerId: z.string().min(1),
})

export type PendingJoinRequest = z.infer<typeof storedRequestSchema>

export interface GroupInvite {
  inviteId: string
  link: string
  payload: JoinPayload
}

export interface StoredInvite {
  inviteId: string
  /** Random invite secret of the link; known to every member via the main room. */
  secretHex: string
  kind: 'device' | 'person'
  expiresAt: number
}

export interface WelcomePayload {
  groupId: string
  approverDevicePub: string
  epochKeyHex: string
  groupName: string | null
  control: SignedControlEvent[]
}

const storedInviteSchema = z.object({
  inviteId: z.string().regex(/^[0-9a-f]{64}$/),
  secretHex: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(['device', 'person']),
  expiresAt: z.number().int().positive(),
})

const welcomePayloadSchemaDef = z.object({
  groupId: z.string().regex(/^[0-9a-f]{64}$/),
  approverDevicePub: z.string().regex(/^[0-9a-f]{64}$/),
  epochKeyHex: z.string().regex(/^[0-9a-f]{64}$/),
  groupName: z.string().nullable(),
  control: z.array(z.object({
    id: z.string().regex(/^[0-9a-f]{64}$/),
    pubkey: z.string().regex(/^[0-9a-f]{64}$/),
    created_at: z.number().int().nonnegative(),
    kind: z.literal(9901),
    tags: z.array(z.array(z.string())),
    content: z.string(),
    sig: z.string().regex(/^[0-9a-f]{128}$/),
  })),
})

export const welcomePayloadSchema = welcomePayloadSchemaDef

export function parseWelcomePayload(value: unknown): WelcomePayload | null {
  const parsed = welcomePayloadSchema.safeParse(value)
  return parsed.success ? parsed.data : null
}

export function welcomePayloadToUnknown(welcome: WelcomePayload): unknown {
  return welcomePayloadSchema.parse(welcome)
}

/** Invites this device knows (own or received from members), newest first. */
export async function readStoredInvites(database: AppDatabase): Promise<StoredInvite[]> {
  const stored = await database.meta.get(INVITES_KEY)
  if (stored === undefined || !Array.isArray(stored.value)) return []
  return stored.value.flatMap((entry) => {
    const parsed = storedInviteSchema.safeParse(entry)
    return parsed.success ? [parsed.data] : []
  }).sort((left, right) => right.expiresAt - left.expiresAt)
}

/** Adds an invite to the local list (merged by invite id). */
export async function storeInvite(database: AppDatabase, invite: StoredInvite): Promise<void> {
  const validated = storedInviteSchema.parse(invite)
  const invites = await readStoredInvites(database)
  const next = [...invites.filter((entry) => entry.inviteId !== validated.inviteId), validated]
  await database.meta.put({ key: INVITES_KEY, value: next })
}

export async function removeExpiredInvites(database: AppDatabase, now: () => number = Date.now): Promise<void> {
  const invites = await readStoredInvites(database)
  const kept = invites.filter((invite) => invite.expiresAt > now())
  if (kept.length !== invites.length) {
    await database.meta.put({ key: INVITES_KEY, value: kept })
  }
}

/**
 * Create an invite (inviter side, SPEC §7.1): appends an `invite.create`
 * control entry (id = hash of the random secret) and returns the join link.
 * Device invites are for the signer's own member (allowed for every member);
 * person invites require owner/admin (checked via `canApply`).
 */
export async function createInvite(
  database: AppDatabase,
  device: DeviceIdentity,
  kind: 'device' | 'person',
  appUrl: string,
  now: () => number = Date.now,
): Promise<GroupInvite> {
  const chain = await loadControlChain(database)
  if (chain.groupId === null) {
    throw new Error('Für diese Gruppe fehlt eine Kontrolle.')
  }
  const signerMemberId = chain.state.devices[device.devicePub]?.memberId
  if (signerMemberId === undefined) {
    throw new Error('Dein Gerät ist kein Mitglied dieser Gruppe.')
  }
  const secretHex = bytesToHex(generateRandomSecret())
  const payload: JoinPayload = {
    groupId: chain.groupId,
    secret: secretHex,
    kind,
    expiresAt: now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
  }
  // SPEC §7.1: the invite id is the hash of the invite secret.
  const inviteId = await sha256Hex(secretHex)
  const invitePayload: ControlPayload = kind === 'person'
    ? { type: 'invite.create', inviteId, kind: 'person', expiresAt: payload.expiresAt, maxUses: PERSON_INVITE_MAX_USES }
    : { type: 'invite.create', inviteId, kind: 'device', memberId: signerMemberId, expiresAt: payload.expiresAt, maxUses: DEVICE_INVITE_MAX_USES }
  await appendControlPayload(database, device, chain, invitePayload, now)
  await storeInvite(database, { inviteId, secretHex, kind, expiresAt: payload.expiresAt })
  return { inviteId, link: buildJoinLink(appUrl, payload), payload }
}

/**
 * Build the join request (joiner side, SPEC §7.2): validates the input and
 * the link expiry; the transport (invite room) delivers it to the approvers.
 */
export async function createJoinRequest(
  device: DeviceIdentity,
  payload: JoinPayload,
  input: { name: string; deviceName: string },
  now: () => number = Date.now,
): Promise<{ request: JoinRequestPayload; code: string }> {
  const name = input.name.trim()
  const deviceName = input.deviceName.trim()
  if (payload.kind === 'person' && name.length === 0) {
    throw new Error('Bitte gib deinen Namen ein.')
  }
  if (deviceName.length === 0) {
    throw new Error('Bitte gib einen Gerätenamen ein.')
  }
  if (payload.expiresAt <= now()) {
    throw new Error('Dieser Einladungslink ist abgelaufen.')
  }
  const request: JoinRequestPayload = {
    requestId: crypto.randomUUID(),
    inviteId: await sha256Hex(payload.secret),
    joinerPublicKey: device.devicePub,
    name: payload.kind === 'person' ? name : null,
    deviceName,
    kind: payload.kind,
    submittedAtMs: now(),
  }
  return { request, code: confirmationCode(device.devicePub) }
}

/** Pending join requests of all known invites, decrypted and validated. */
export async function readPendingJoinRequests(database: AppDatabase): Promise<PendingJoinRequest[]> {
  const invites = await readStoredInvites(database)
  const requests: PendingJoinRequest[] = []
  for (const invite of invites) {
    const stored = await database.meta.get(JOIN_REQUESTS_KEY_PREFIX + invite.inviteId)
    if (stored === undefined || !Array.isArray(stored.value)) continue
    for (const entry of stored.value) {
      const parsed = storedRequestSchema.safeParse(entry)
      if (!parsed.success) continue
      if (parsed.data.inviteId !== invite.inviteId) continue
      requests.push(parsed.data)
    }
  }
  return requests
}

/** Stores a received join request (deduplicated by request id). */
export async function storeJoinRequest(
  database: AppDatabase,
  inviteId: string,
  request: JoinRequestPayload,
  peerId: string,
): Promise<void> {
  const key = JOIN_REQUESTS_KEY_PREFIX + inviteId
  const stored = await database.meta.get(key)
  const existing = stored !== undefined && Array.isArray(stored.value) ? stored.value : []
  const next = [
    ...existing.filter((entry) => (entry as JoinRequestPayload).requestId !== request.requestId),
    { ...request, peerId },
  ]
  await database.meta.put({ key, value: next })
}

export async function removeJoinRequest(database: AppDatabase, inviteId: string, requestId: string): Promise<void> {
  const key = JOIN_REQUESTS_KEY_PREFIX + inviteId
  const stored = await database.meta.get(key)
  const existing = stored !== undefined && Array.isArray(stored.value) ? stored.value : []
  await database.meta.put({ key, value: existing.filter((entry) => (entry as JoinRequestPayload).requestId !== requestId) })
}

/**
 * Approve a join request (approver side, SPEC §7.4): appends `member.add`
 * (persons) and `device.add` control entries — unless the device is already a
 * member (idempotent re-approval) — and returns the welcome (full control
 * chain and current epoch key) for the caller to deliver NIP-44-encrypted.
 */
export async function approveJoinRequest(
  database: AppDatabase,
  device: DeviceIdentity,
  request: JoinRequestPayload,
  now: () => number = Date.now,
): Promise<WelcomePayload> {
  const chain = await loadControlChain(database)
  if (chain.groupId === null) {
    throw new Error('Für diese Gruppe fehlt eine Kontrolle.')
  }
  const inviteEntry = chain.bodies.find(
    (body) => body.type === 'invite.create' && body.payload.type === 'invite.create' && body.payload.inviteId === request.inviteId,
  )
  if (inviteEntry === undefined) {
    throw new Error('Die zugehörige Einladung wurde nicht gefunden.')
  }
  if (inviteEntry.payload.type !== 'invite.create') {
    throw new Error('Die zugehörige Einladung ist ungültig.')
  }
  if (inviteEntry.payload.expiresAt <= now()) {
    throw new Error('Diese Einladung ist abgelaufen.')
  }

  const alreadyMember = chain.state.devices[request.joinerPublicKey] !== undefined
  if (!alreadyMember) {
    if (request.kind === 'person') {
      const memberId = crypto.randomUUID()
      await appendControlPayload(database, device, await loadControlChain(database), { type: 'member.add', memberId, name: request.name ?? undefined }, now)
      await appendControlPayload(database, device, await loadControlChain(database), { type: 'device.add', memberId, devicePub: request.joinerPublicKey, name: request.deviceName }, now)
    } else {
      const memberId = inviteEntry.payload.memberId ?? chain.state.devices[device.devicePub]?.memberId
      if (memberId === undefined) {
        throw new Error('Die Einladung gehört zu keinem Mitglied dieser Gruppe.')
      }
      await appendControlPayload(database, device, await loadControlChain(database), { type: 'device.add', memberId, devicePub: request.joinerPublicKey, name: request.deviceName }, now)
    }
  }

  const freshChain = await loadControlChain(database)
  if (freshChain.groupId === null) {
    throw new Error('Für diese Gruppe fehlt eine Kontrolle.')
  }
  const epochKey = await loadEpochKeyForGroup(database, freshChain.groupId)
  if (epochKey === null) {
    throw new Error('Für diese Gruppe fehlt der Gruppenschlüssel.')
  }
  await removeJoinRequest(database, request.inviteId, request.requestId)
  return {
    groupId: freshChain.groupId,
    approverDevicePub: device.devicePub,
    epochKeyHex: bytesToHex(epochKey.bytes),
    groupName: freshChain.state.groupName,
    control: freshChain.entries,
  }
}

/**
 * Verify a welcome (joiner side, SPEC §7.5): the chain's genesis event id must
 * equal the `groupId` from the join link. Throws with a German message.
 */
export function verifyWelcome(welcome: WelcomePayload, expectedGroupId: string): void {
  const genesis = welcome.control[0]
  if (welcome.groupId !== expectedGroupId || genesis === undefined || genesis.id !== expectedGroupId) {
    throw new Error('Die Gruppe dieser Einladung stimmt nicht überein.')
  }
}

/**
 * Import a verified welcome (joiner side): persists the received control
 * chain and the group's epoch key, marking the group as current.
 */
export async function importWelcome(database: AppDatabase, welcome: WelcomePayload): Promise<ControlChainResult> {
  await createControlRepository(database).bulkPutControlEntries(welcome.control)
  await storeEpochKeyForGroup(database, welcome.groupId, hexToBytes(welcome.epochKeyHex))
  await database.meta.put({ key: CURRENT_GROUP_KEY, value: welcome.groupId })
  return loadControlChain(database)
}

/**
 * True when this device already holds data that the welcome would replace
 * (a different current group, or ops of another group). The UI must ask
 * before such data is wiped (TODO Task 2).
 */
export async function hasConflictingLocalData(database: AppDatabase, incomingGroupId: string): Promise<boolean> {
  const stored = await database.meta.get(CURRENT_GROUP_KEY)
  if (stored !== undefined && typeof stored.value === 'string' && stored.value !== incomingGroupId) {
    return true
  }
  const ops = await createOpsRepository(database).getAllOps()
  return ops.some((op) => {
    try {
      const body = JSON.parse(op.content) as { groupId?: string }
      return body.groupId !== incomingGroupId
    } catch {
      return true
    }
  })
}

/** Deletes all local ops (used when the user confirms replacing legacy data). */
export async function clearLocalOps(database: AppDatabase): Promise<void> {
  await createOpsRepository(database).clearOps()
}
