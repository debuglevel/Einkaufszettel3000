import { z } from 'zod'
import { bytesToHex, hexToBytes } from '../lib/hex'
import type { AppDatabase } from '../data/db'

/**
 * Outer signing key for mailbox events (SPEC §6.2): a random key per device
 * and epoch, stored locally, so relays cannot link groups. Authenticity of the
 * content comes from the inner signatures.
 */

const mailboxKeySchema = z.object({ secretKey: z.string().regex(/^[0-9a-f]{64}$/) })
const mailboxKeyMetaKey = (groupId: string): string => `mailbox-key:${groupId}`

/** Loads this device's mailbox signing key for one group, or creates it. */
export async function loadOrCreateMailboxSigner(database: AppDatabase, groupId: string): Promise<Uint8Array> {
  const stored = await database.meta.get(mailboxKeyMetaKey(groupId))
  if (stored !== undefined) {
    const parsed = mailboxKeySchema.parse(stored.value)
    return hexToBytes(parsed.secretKey)
  }
  const secretKey = crypto.getRandomValues(new Uint8Array(32))
  await database.meta.put({ key: mailboxKeyMetaKey(groupId), value: { secretKey: bytesToHex(secretKey) } })
  return secretKey
}
