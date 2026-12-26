import { z } from 'zod'
import { bytesToHex, hexToBytes } from '../lib/hex'
import type { AppDatabase } from '../data/db'

/**
 * Group keys (SPEC §5.1, §6). Every HKDF derivation for a group (payloadKey,
 * roomPassword, roomId, mailboxTopic) comes from the group's current epoch
 * key. The epoch key is random 32 bytes, stored per group, and rotated on
 * member/device removal in a later phase.
 */

export interface EpochKey {
  /** Raw 32-byte epoch key material; never leaves the device unencrypted. */
  bytes: Uint8Array
}

export interface GroupKeyDerivations {
  payloadKey: string
  roomPassword: string
  roomId: string
  mailboxTopic: string
}

const epochKeyMetaSchema = z.object({
  epochKey: z.string().regex(/^[0-9a-f]{64}$/),
})

/** The epoch key is stored per group (SPEC §5.1). */
const epochKeyMetaKey = (groupId: string): string => `epoch-key:${groupId}`

/** HKDF-SHA-256 over the epoch key with a distinct `info` string (SPEC §6). */
async function hkdfFromEpochKey(
  epochKey: Uint8Array,
  info: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    epochKey as unknown as ArrayBuffer,
    { name: 'HKDF', hash: 'SHA-256' },
    false,
    ['deriveBits'],
  )
  const digest = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(info) },
    key,
    256,
  )
  return bytesToHex(new Uint8Array(digest))
}

/** Derive all four HKDF secrets from an epoch key (distinct info strings). */
export async function deriveGroupKeyDerivations(epochKey: Uint8Array): Promise<GroupKeyDerivations> {
  return {
    payloadKey: await hkdfFromEpochKey(epochKey, 'payloadKey'),
    roomPassword: await hkdfFromEpochKey(epochKey, 'roomPassword'),
    roomId: await hkdfFromEpochKey(epochKey, 'roomId'),
    mailboxTopic: await hkdfFromEpochKey(epochKey, 'mailboxTopic'),
  }
}

/** Generate a fresh random 32-byte key (epoch key or invite secret). */
export function generateRandomSecret(): Uint8Array {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return bytes
}

/** Generate a fresh random 32-byte epoch key. */
export function generateEpochKey(): Uint8Array {
  return generateRandomSecret()
}

/** Load the stored epoch key of one group, or null when this device has none. */
export async function loadEpochKeyForGroup(database: AppDatabase, groupId: string): Promise<EpochKey | null> {
  const stored = await database.meta.get(epochKeyMetaKey(groupId))
  if (stored === undefined) return null
  const parsed = epochKeyMetaSchema.parse(stored.value)
  return { bytes: hexToBytes(parsed.epochKey) }
}

/** Store the epoch key of one group (bootstrap or welcome import). */
export async function storeEpochKeyForGroup(database: AppDatabase, groupId: string, epochKey: Uint8Array): Promise<void> {
  await database.meta.put({ key: epochKeyMetaKey(groupId), value: { epochKey: bytesToHex(epochKey) } })
}
