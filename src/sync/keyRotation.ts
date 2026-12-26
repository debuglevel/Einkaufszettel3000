/**
 * Key rotation on member/device removal (SPEC §12, Task 4): when a
 * `member.remove` or `device.remove` control entry is applied, a fresh random
 * 32-byte epoch key replaces the group's current key and the four HKDF-derived
 * secrets are re-derived from it. Previously encrypted content can then no
 * longer be decrypted by removed members/devices.
 */

import type { AppDatabase } from '../data/db'
import { bytesToHex } from '../lib/hex'
import { generateEpochKey, deriveGroupKeyDerivations, storeEpochKeyForGroup } from '../crypto/groupKeys'
import type { GroupKeyDerivations } from '../crypto/groupKeys'
import type { ControlBody, ControlState } from '../domain/control'
import { applyControl, canApply } from '../domain/control'
import type { GroupContext } from './types'

export interface KeyRotationResult {
  /** Raw 32-byte epoch key material (hex) after rotation. */
  newEpochKeyHex: string
  /** Derived group keys (payloadKey, roomPassword, roomId, mailboxTopic) from the new epoch key. */
  derivations: GroupKeyDerivations
}

/** Whether a control body triggers an epoch-key rotation (SPEC §12). */
export function triggersRotation(entry: ControlBody): boolean {
  return entry.type === 'member.remove' || entry.type === 'device.remove'
}

/** Build an updated GroupContext from new derivations, keeping identity fields. */
export function applyDerivationsToContext(
  context: GroupContext,
  derivations: GroupKeyDerivations,
): GroupContext {
  return {
    ...context,
    payloadKey: derivations.payloadKey,
    roomPassword: derivations.roomPassword,
    roomId: derivations.roomId,
    mailboxTopic: derivations.mailboxTopic,
  }
}

/**
 * Generate a fresh random 32-byte epoch key and store it for the group.
 * Returns the raw key bytes and the derived group keys.
 */
export async function rotateEpochKey(database: AppDatabase, groupId: string): Promise<KeyRotationResult> {
  const newBytes = generateEpochKey()
  await storeEpochKeyForGroup(database, groupId, newBytes)
  return {
    newEpochKeyHex: bytesToHex(newBytes),
    derivations: await deriveGroupKeyDerivations(newBytes),
  }
}

/**
 * Apply a control entry locally, rotating the group's epoch key when the entry
 * removes a member or device (SPEC §12). Permissions are verified via
 * `canApply` first. Returns the next control state and, when rotated, the new
 * group context with re-derived secrets.
 */
export async function applyControlEntry(
  database: AppDatabase,
  groupId: string,
  state: ControlState,
  signerDevicePub: string,
  entry: ControlBody,
  context: GroupContext,
): Promise<{ state: ControlState; context: GroupContext }> {
  if (!canApply(state, signerDevicePub, entry)) {
    return { state, context }
  }
  const nextState = applyControl(state, entry)
  if (!triggersRotation(entry)) {
    return { state: nextState, context }
  }
  const rotation = await rotateEpochKey(database, groupId)
  const nextContext = applyDerivationsToContext(context, rotation.derivations)
  return { state: nextState, context: nextContext }
}
