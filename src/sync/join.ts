
/**
 * "Weiteres Gerät hinzufügen" join flow helpers (SPEC §7).
 *
 * Join link: `<appUrl>#/join/<base64url({groupId, secret, kind: 'device'|'person', expiresAt})>`.
 * It never contains the group or epoch key (§7): the random `secret` only
 * derives the invite room and the join-request encryption. After manual
 * confirmation the approver sends a NIP-44-encrypted welcome with the control
 * chain and the current epoch key (SPEC §7.4).
 */

import { z } from 'zod'
import { getConversationKey, encrypt, decrypt } from 'nostr-tools/nip44'

const joinPayloadSchema = z.object({
  groupId: z.string().regex(/^[0-9a-f]{64}$/),
  /** Random invite secret; derives the invite room and request encryption only. */
  secret: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(['device', 'person']),
  expiresAt: z.number().int().positive(),
})

export type JoinKind = 'device' | 'person'
export type JoinPayload = z.infer<typeof joinPayloadSchema>

/** Encode a join payload into the link fragment (without the `#/join/` prefix). */
export function encodeJoinPayload(payload: JoinPayload): string {
  const parsed = joinPayloadSchema.parse(payload)
  const json = JSON.stringify(parsed)
  const bytes = new TextEncoder().encode(json)
  // base64url (no padding)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Decode and validate a join link fragment (accepts with or without `#/join/`). */
export function decodeJoinPayload(input: string): JoinPayload | null {
  const encoded = input.replace(/^#?\/?join\/?/, '').trim()
  if (encoded.length === 0) return null
  try {
    const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/')
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return joinPayloadSchema.parse(json)
  } catch {
    return null
  }
}

/** Build the full join link. */
export function buildJoinLink(appUrl: string, payload: JoinPayload): string {
  return `${appUrl.replace(/\/$/, '')}#/join/${encodeJoinPayload(payload)}`
}

/** A 4-character confirmation code from a joiner's public key (SPEC §7.3). */
export function confirmationCode(joinerPublicKey: string): string {
  // Simply take the first four uppercase hex groups; both sides compute the
  // same value from the joiner's public key without leaking secrets.
  return joinerPublicKey.toUpperCase().slice(0, 4)
}

/** Encrypt a welcome payload for a specific joiner device key (NIP-44). */
export function encryptWelcome(
  signerSecretKey: Uint8Array,
  joinerPublicKey: string,
  welcome: unknown,
): string {
  const conversationKey = getConversationKey(signerSecretKey, joinerPublicKey)
  return encrypt(JSON.stringify(welcome), conversationKey)
}

/** Decrypt a welcome payload received from a known signer device (NIP-44). */
export function decryptWelcome<T>(
  joinerSecretKey: Uint8Array,
  signerPublicKey: string,
  ciphertext: string,
  schema: z.ZodType<T>,
): T {
  const conversationKey = getConversationKey(joinerSecretKey, signerPublicKey)
  const plaintext = decrypt(ciphertext, conversationKey)
  return schema.parse(JSON.parse(plaintext))
}