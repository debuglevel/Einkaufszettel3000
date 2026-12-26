import { z } from 'zod'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { bytesToHex, hexToBytes } from '../lib/hex'
import type { AppDatabase } from '../data/db'

export interface DeviceIdentity {
  secretKey: Uint8Array
  devicePub: string
}

const deviceIdentitySchema = z.object({
  secretKey: z.string().regex(/^[0-9a-f]{64}$/),
  devicePub: z.string().regex(/^[0-9a-f]{64}$/),
})

const IDENTITY_META_KEY = 'device-identity'

/**
 * Load or create the local device identity (secp256k1 key pair) for a given
 * Dexie database. The secret key never leaves the device; it is stored only as
 * an opaque hex string inside IndexedDB.
 */
export async function loadOrCreateDeviceIdentity(database: AppDatabase): Promise<DeviceIdentity> {
  // One transaction, so concurrent first-time callers cannot create two keys.
  return database.transaction('rw', database.meta, async () => {
    const stored = await database.meta.get(IDENTITY_META_KEY)
    if (stored !== undefined) {
      const parsed = deviceIdentitySchema.parse(stored.value)
      return { secretKey: hexToBytes(parsed.secretKey), devicePub: parsed.devicePub }
    }
    const secretKey = generateSecretKey()
    const devicePub = getPublicKey(secretKey)
    await database.meta.put({ key: IDENTITY_META_KEY, value: { secretKey: bytesToHex(secretKey), devicePub } })
    return { secretKey, devicePub }
  })
}
