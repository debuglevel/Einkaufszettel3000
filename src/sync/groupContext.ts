/**
 * One group context for everything (SPEC §5, §6, TODO Task 2): the group id
 * is the genesis event id of the control chain; the epoch key is stored per
 * group and all four transport secrets (payloadKey, roomPassword, roomId,
 * mailboxTopic) are derived from it with `deriveGroupKeyDerivations`.
 *
 * A joining device never bootstraps its own chain: while a join flow is open
 * (`join-pending` marker) `ensureGroupContext` returns null instead of
 * creating a genesis.
 */

import type { AppDatabase } from '../data/db'
import { createControlRepository } from '../data/controlRepository'
import { createOpsRepository } from '../data/opsRepository'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import {
  deriveGroupKeyDerivations,
  generateEpochKey,
  loadEpochKeyForGroup,
  storeEpochKeyForGroup,
} from '../crypto/groupKeys'
import { bytesToHex } from '../lib/hex'
import { canApply } from '../domain/control'
import { createSignedControlEntry, foldControlEvents } from '../domain/controlEvents'
import type { ControlBody, ControlPayload } from '../domain/control'
import type { ControlChainResult, SignedControlEvent } from '../domain/controlEvents'

export interface GroupContextInfo {
  /** Group id = genesis event id of the control chain. */
  groupId: string
  /** Current epoch key as hex (never leaves the device). */
  epochKeyHex: string
  /** All four HKDF derivations used by live sync and the mailbox (SPEC §6). */
  derivations: {
    payloadKey: string
    roomPassword: string
    roomId: string
    mailboxTopic: string
  }
}

const CURRENT_GROUP_KEY = 'current-group-id'
const JOIN_PENDING_KEY = 'join-pending'
/** Group id used before the control chain existed (SPEC §15 temporary pairing). */

/** Fold all persisted control entries into the chain state. */
export async function loadControlChain(database: AppDatabase): Promise<ControlChainResult> {
  const repository = createControlRepository(database)
  return foldControlEvents(await repository.getAllControlEntries())
}

/** Marks that a join flow is open so no local genesis is created meanwhile. */
export async function setJoinPending(database: AppDatabase, pending: boolean): Promise<void> {
  if (pending) {
    await database.meta.put({ key: JOIN_PENDING_KEY, value: true })
  } else {
    await database.meta.delete(JOIN_PENDING_KEY)
  }
}

async function isJoinPending(database: AppDatabase): Promise<boolean> {
  const stored = await database.meta.get(JOIN_PENDING_KEY)
  return stored !== undefined && stored.value === true
}

/**
 * The group context of this device, or null when there is no group yet.
 * Throws when a chain exists without its epoch key (inconsistent state).
 */
export async function loadGroupContext(database: AppDatabase): Promise<GroupContextInfo | null> {
  const chain = await loadControlChain(database)
  if (chain.groupId === null) return null
  const epochKey = await loadEpochKeyForGroup(database, chain.groupId)
  if (epochKey === null) {
    throw new Error('Für diese Gruppe fehlt der Gruppenschlüssel.')
  }
  return {
    groupId: chain.groupId,
    epochKeyHex: bytesToHex(epochKey.bytes),
    derivations: await deriveGroupKeyDerivations(epochKey.bytes),
  }
}

/**
 * Ensures the device has a group context: the first device of a fresh
 * database creates the genesis and the epoch key (SPEC §5.2); later devices
 * get both through the §7 welcome. Returns null while a join flow is open.
 */
export async function ensureGroupContext(
  database: AppDatabase,
  device: DeviceIdentity,
  now: () => number = Date.now,
  groupName: string = 'Einkaufsgruppe',
): Promise<GroupContextInfo | null> {
  if (await isJoinPending(database)) return null
  let existing: GroupContextInfo | null = null
  try {
    existing = await loadGroupContext(database)
  } catch {
    // A chain without its epoch key is unusable. When this device is not part
    // of that chain it is a stale leftover (e.g. peers republished their chain
    // into the wiped database before the reload) and is discarded (user feedback).
    const chain = await loadControlChain(database)
    if (chain.groupId !== null && chain.state.devices[device.devicePub] === undefined) {
      await deleteOpsForOtherGroups(database, null)
      await createControlRepository(database).clearControlEntries()
    } else {
      throw new Error('Für diese Gruppe fehlt der Gruppenschlüssel.')
    }
  }
  if (existing !== null) return existing

  const body: ControlBody = {
    groupId: '',
    prevId: null,
    epoch: 0,
    type: 'genesis',
    payload: { type: 'genesis', ownerMemberId: crypto.randomUUID(), ownerDevicePub: device.devicePub, groupName },
  }
  await createControlRepository(database).putControlEntry(
    createSignedControlEntry(body, device.secretKey, Math.floor(now() / 1000)),
  )
  const chain = await loadControlChain(database)
  const groupId = chain.groupId
  if (groupId === null) {
    throw new Error('Die Gruppe konnte nicht erstellt werden.')
  }
  const epochKey = generateEpochKey()
  await storeEpochKeyForGroup(database, groupId, epochKey)
  await database.meta.put({ key: CURRENT_GROUP_KEY, value: groupId })
  const context = await loadGroupContext(database)
  if (context === null) {
    throw new Error('Die Gruppe konnte nicht erstellt werden.')
  }
  return context
}

/** Appends a control entry after checking `canApply` (SPEC §5.2/§5.3). */
export async function appendControlPayload(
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

/** The group id inside an op body, or null when it cannot be parsed. */
export function opGroupId(op: import('../domain/types').SignedOp): string | null {
  try {
    const body = JSON.parse(op.content) as { groupId?: string }
    return body.groupId ?? null
  } catch {
    return null
  }
}

/** Ops of one group only (the op body carries the group id). */
export async function getOpsByGroup(database: AppDatabase, groupId: string): Promise<import('../domain/types').SignedOp[]> {
  const repository = createOpsRepository(database)
  const ops = await repository.getAllOps()
  return ops.filter((op) => {
    try {
      const body = JSON.parse(op.content) as { groupId?: string }
      return body.groupId === groupId
    } catch {
      return false
    }
  })
}

/** True when ops of other groups (legacy test data) exist in this database. */
export async function hasLegacyOps(database: AppDatabase, currentGroupId: string | null): Promise<boolean> {
  const repository = createOpsRepository(database)
  const ops = await repository.getAllOps()
  if (currentGroupId === null) return ops.length > 0
  return ops.some((op) => {
    try {
      const body = JSON.parse(op.content) as { groupId?: string }
      return body.groupId !== currentGroupId
    } catch {
      return true
    }
  })
}

/** Deletes ops of other groups (legacy test data); never touches the current group. */
export async function deleteOpsForOtherGroups(database: AppDatabase, keepGroupId: string | null): Promise<void> {
  const repository = createOpsRepository(database)
  const ops = await repository.getAllOps()
  for (const op of ops) {
    let stale: boolean
    try {
      const body = JSON.parse(op.content) as { groupId?: string }
      stale = body.groupId !== keepGroupId
    } catch {
      stale = true
    }
    if (stale) {
      await repository.deleteOp(op.id)
    }
  }
}
