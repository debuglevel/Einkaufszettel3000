/**
 * Phase 12: key rotation on member/device removal (SPEC §12).
 *
 * When a `member.remove` or `device.remove` control op is applied locally, the
 * epoch key is rotated: a fresh random 32-byte epoch key is generated, persisted
 * in the app database via `storeEpochKey`, and the four HKDF-derived secrets
 * (`payloadKey`, `roomPassword`, `roomId`, `mailboxTopic`) are re-derived from
 * the new epoch key via `deriveGroupKeyDerivations`. Previously encrypted content
 * can then no longer be decrypted by removed members/devices — they receive
 * nothing new while remaining members keep history.
 */

import type { AppDatabase } from '../data/db'
import { bytesToHex } from '../lib/hex'
import {
  generateEpochKey,
  deriveGroupKeyDerivations,
  storeEpochKey,
} from '../crypto/groupKeys'
import type { GroupKeyDerivations } from '../crypto/groupKeys'
import type { ControlBody, ControlState } from '../domain/control'
import { applyControl, canApply, nextEpoch } from '../domain/control'
import type { GroupContext } from '../sync/types'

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
 * Generate a fresh random 32-byte epoch key and persist it in the app database.
 * Returns the raw key bytes and the derived group keys.
 */
export async function rotateEpochKey(database: AppDatabase): Promise<KeyRotationResult> {
  const newBytes = generateEpochKey()
  await storeEpochKey(database, newBytes)
  return {
    newEpochKeyHex: bytesToHex(newBytes),
    derivations: await deriveGroupKeyDerivations(newBytes),
  }
}

/**
 * Apply a control entry locally, rotating the epoch key when the entry removes a
 * member or device (SPEC §12). Permissions are verified via `canApply` first.
 * Returns the next control state and, when rotated, the new group context with
 * re-derived payload key and mailbox topic.
 */
export async function applyControlEntry(
  database: AppDatabase,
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
  const rotation = await rotateEpochKey(database)
  const nextContext = applyDerivationsToContext(context, rotation.derivations)
  return { state: { ...nextState, epoch: nextEpoch(nextState.epoch) }, context: nextContext }
}
