/**
 * Group sharing / joining flow (SPEC §7), wired to the persisted control
 * chain (SPEC §5.2) and the epoch key (SPEC §5.1).
 *
 * Inviter: `createInvite` appends an `invite.create` control entry and returns
 * the join link `<appUrl>#/join/<base64url(payload)>` (the UI shows it as QR
 * code, copyable link and Web Share target).
 *
 * Approver: `readJoinRequests` decrypts the shared queue with the epoch key;
 * `approveJoinRequest` appends `member.add`/`device.add` control entries and
 * stores a NIP-44-encrypted welcome (control chain + epoch key) addressed to
 * the joiner's device key (SPEC §7.4).
 *
 * Joiner: `takeWelcome` decrypts the welcome and verifies that the chain's
 * genesis event id equals the `groupId` from the link (SPEC §7.5);
 * `importWelcome` persists chain + epoch key so the device becomes a member.
 */

import { z } from 'zod'
import type { AppDatabase } from '../data/db'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import { loadOrCreateEpochKey, storeEpochKey } from '../crypto/groupKeys'
import { bytesToHex, hexToBytes } from '../lib/hex'
import { createControlRepository } from '../data/controlRepository'
import { canApply } from '../domain/control'
import type { ControlBody, ControlPayload } from '../domain/control'
import { createSignedControlEntry, foldControlEvents } from '../domain/controlEvents'
import type { ControlChainResult, SignedControlEvent } from '../domain/controlEvents'
import { buildJoinLink, decryptWelcome, encodeJoinPayload, encryptWelcome } from './join'
import type { JoinPayload } from './join'
import { readJoinRequests, removeJoinRequest, sha256Hex } from './joinQueue'
import type { PendingJoinRequest } from './joinQueue'

const JOIN_WELCOME_KEY_PREFIX = 'join-welcome-'
const INVITE_TTL_DAYS = 7
const PERSON_INVITE_MAX_USES = 20
const DEVICE_INVITE_MAX_USES = 1
const DEFAULT_GROUP_NAME = 'Einkaufsgruppe'

export type { PendingJoinRequest }

export interface GroupInvite {
  inviteId: string
  link: string
  payload: JoinPayload
}

export interface WelcomePayload {
  groupId: string
  approverDevicePub: string
  epochKeyHex: string
  groupName: string | null
  control: SignedControlEvent[]
}

const storedWelcomeSchema = z.object({
  approverDevicePub: z.string().regex(/^[0-9a-f]{64}$/),
  ciphertext: z.string().min(1),
})

const welcomePayloadSchema = z.object({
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

/** Fold all persisted control entries into the chain state. */
export async function loadControlChain(database: AppDatabase): Promise<ControlChainResult> {
  const repository = createControlRepository(database)
  return foldControlEvents(await repository.getAllControlEntries())
}

/**
 * Ensure the control chain has a genesis: the first device of a database
 * becomes the owner (SPEC §5.2). Later devices are added through the join flow.
 */
export async function ensureControlChain(
  database: AppDatabase,
  device: DeviceIdentity,
  groupName: string = DEFAULT_GROUP_NAME,
  now: () => number = Date.now,
): Promise<ControlChainResult> {
  const chain = await loadControlChain(database)
  if (chain.groupId !== null) return chain
  const body: ControlBody = {
    groupId: '',
    prevId: null,
    epoch: 0,
    type: 'genesis',
    payload: { type: 'genesis', ownerMemberId: crypto.randomUUID(), ownerDevicePub: device.devicePub, groupName },
  }
  const repository = createControlRepository(database)
  await repository.putControlEntry(createSignedControlEntry(body, device.secretKey, Math.floor(now() / 1000)))
  return loadControlChain(database)
}

async function appendControlPayload(
  database: AppDatabase,
  device: DeviceIdentity,
  chain: ControlChainResult,
  payload: ControlPayload,
  now: () => number,
): Promise<SignedControlEvent> {
  if (chain.headEventId === null || chain.groupId === null) {
    throw new Error('Für diese Gruppe fehlt eine Kontrolle.')
  }
  const body: ControlBody = { groupId: chain.groupId, prevId: chain.headEventId, epoch: chain.state.epoch, type: payload.type, payload }
  if (!canApply(chain.state, device.devicePub, body)) {
    throw new Error('Du hast keine Berechtigung für diese Aktion.')
  }
  const repository = createControlRepository(database)
  const entry = createSignedControlEntry(body, device.secretKey, Math.floor(now() / 1000))
  await repository.putControlEntry(entry)
  return entry
}

/**
 * Create an invite (inviter side, SPEC §7.1): appends an `invite.create`
 * control entry and returns the join link. Device invites are for the
 * signer's own member (allowed for every member); person invites require
 * owner/admin (checked via `canApply`).
 */
export async function createInvite(
  database: AppDatabase,
  device: DeviceIdentity,
  kind: 'device' | 'person',
  appUrl: string,
  now: () => number = Date.now,
): Promise<GroupInvite> {
  const chain = await ensureControlChain(database, device, DEFAULT_GROUP_NAME, now)
  if (chain.groupId === null) {
    throw new Error('Für diese Gruppe fehlt eine Kontrolle.')
  }
  const signerMemberId = chain.state.devices[device.devicePub]?.memberId
  if (signerMemberId === undefined) {
    throw new Error('Dein Gerät ist kein Mitglied dieser Gruppe.')
  }
  const epochKey = await loadOrCreateEpochKey(database)
  const payload: JoinPayload = {
    groupId: chain.groupId,
    epochKey: bytesToHex(epochKey.bytes),
    kind,
    expiresAt: now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
  }
  const inviteId = await sha256Hex(encodeJoinPayload(payload))
  const invitePayload: ControlPayload = kind === 'person'
    ? { type: 'invite.create', inviteId, kind: 'person', expiresAt: payload.expiresAt, maxUses: PERSON_INVITE_MAX_USES }
    : { type: 'invite.create', inviteId, kind: 'device', memberId: signerMemberId, expiresAt: payload.expiresAt, maxUses: DEVICE_INVITE_MAX_USES }
  await appendControlPayload(database, device, chain, invitePayload, now)
  return { inviteId, link: buildJoinLink(appUrl, payload), payload }
}

/** Read the pending join requests for this group (approver side). */
export async function readPendingJoinRequests(database: AppDatabase): Promise<PendingJoinRequest[]> {
  const chain = await loadControlChain(database)
  if (chain.groupId === null) return []
  const epochKey = await loadOrCreateEpochKey(database)
  return readJoinRequests(database, bytesToHex(epochKey.bytes))
}

/**
 * Approve a join request (approver side, SPEC §7.4): appends `member.add`
 * (persons) and `device.add` control entries, then stores the welcome — the
 * full control chain and current epoch key — NIP-44-encrypted to the joiner's
 * device key. The request is removed from the queue.
 */
export async function approveJoinRequest(
  database: AppDatabase,
  device: DeviceIdentity,
  requestId: string,
  now: () => number = Date.now,
): Promise<void> {
  const requests = await readPendingJoinRequests(database)
  const request = requests.find((entry) => entry.requestId === requestId)
  if (request === undefined) {
    throw new Error('Kein Beitrittsgesuch mit dieser Kennung gefunden.')
  }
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
  const epochKey = await loadOrCreateEpochKey(database)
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
  const freshChain = await loadControlChain(database)
  if (freshChain.groupId === null) {
    throw new Error('Für diese Gruppe fehlt eine Kontrolle.')
  }
  const welcome = {
    groupId: freshChain.groupId,
    approverDevicePub: device.devicePub,
    epochKeyHex: bytesToHex(epochKey.bytes),
    groupName: freshChain.state.groupName,
    control: freshChain.entries,
  }
  const ciphertext = encryptWelcome(device.secretKey, request.joinerPublicKey, welcome)
  await database.meta.put({ key: JOIN_WELCOME_KEY_PREFIX + requestId, value: { approverDevicePub: device.devicePub, ciphertext } })
  await removeJoinRequest(database, requestId)
}

/**
 * Take the welcome (joiner side, SPEC §7.4/§7.5): decrypts it with this
 * device's secret key and the approver's public key, and verifies that the
 * welcome's genesis event id equals the `groupId` from the join link. Returns
 * null while no welcome has arrived yet.
 */
export async function takeWelcome(
  database: AppDatabase,
  device: DeviceIdentity,
  requestId: string,
  expectedGroupId: string,
): Promise<WelcomePayload | null> {
  const stored = await database.meta.get(JOIN_WELCOME_KEY_PREFIX + requestId)
  if (stored === undefined) return null
  const parsed = storedWelcomeSchema.safeParse(stored.value)
  if (!parsed.success) return null
  const welcome = decryptWelcome(device.secretKey, parsed.data.approverDevicePub, parsed.data.ciphertext, welcomePayloadSchema)
  if (welcome.groupId !== expectedGroupId) {
    throw new Error('Die Gruppe dieser Einladung stimmt nicht überein.')
  }
  const genesis = welcome.control[0]
  if (genesis === undefined || genesis.id !== expectedGroupId) {
    throw new Error('Die Gruppenkennung der Bestätigung stimmt nicht überein.')
  }
  return welcome
}

/**
 * Import a verified welcome (joiner side): persists the received control
 * chain and the group's epoch key in this device's database. Afterwards the
 * device is a member of the group (its device key is in the chain).
 */
export async function importWelcome(database: AppDatabase, welcome: WelcomePayload): Promise<ControlChainResult> {
  const repository = createControlRepository(database)
  await repository.bulkPutControlEntries(welcome.control)
  await storeEpochKey(database, hexToBytes(welcome.epochKeyHex))
  return loadControlChain(database)
}

/** Reject a join request: it is removed from the queue without a chain entry. */
export async function rejectJoinRequest(database: AppDatabase, requestId: string): Promise<void> {
  await removeJoinRequest(database, requestId)
}
