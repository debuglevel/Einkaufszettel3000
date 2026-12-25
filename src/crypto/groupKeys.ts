import { z } from 'zod'
import { bytesToHex, hexToBytes } from '../lib/hex'
import type { AppDatabase } from '../data/db'

/**
 * Group keys (SPEC §5.1, §6). From Phase 10 on, every HKDF derivation for a
 * group (payloadKey, roomPassword, roomId, mailboxTopic) comes from the
 * current epoch key instead of the temporary pairing secret. The epoch key is
 * random 32 bytes; it is rotated on every member/device removal in a later phase.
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

const EPOCH_KEY_META_KEY = 'epoch-key'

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

/** Generate a fresh random 32-byte epoch key. */
export function generateEpochKey(): Uint8Array {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return bytes
}

/** Load the stored epoch key for this database, or create and store one. */
export async function loadOrCreateEpochKey(database: AppDatabase): Promise<EpochKey> {
  const stored = await database.meta.get(EPOCH_KEY_META_KEY)
  if (stored !== undefined) {
    const parsed = epochKeyMetaSchema.parse(stored.value)
    return { bytes: hexToBytes(parsed.epochKey) }
  }
  const bytes = generateEpochKey()
  await database.meta.put({ key: EPOCH_KEY_META_KEY, value: { epochKey: bytesToHex(bytes) } })
  return { bytes }
}

/** Overwrite the stored epoch key (used when key rotation arrives in Phase 12). */
export async function storeEpochKey(database: AppDatabase, epochKey: Uint8Array): Promise<void> {
  await database.meta.put({ key: EPOCH_KEY_META_KEY, value: { epochKey: bytesToHex(epochKey) } })
}
