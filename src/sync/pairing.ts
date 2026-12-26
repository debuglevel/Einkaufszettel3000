/** Parses a temporary-pairing link fragment, e.g. "#/pair/<secret>" or plain secret. */
export function parsePairSecret(input: string): string | null {
  const match = input.match(/^#\/pair\/(.+)$/i)
  return match ? match[1].trim() : null
}

async function hkdfExtract(secret: string, info: string, salt: string = ''): Promise<string> {
  const secretBytes = new TextEncoder().encode(secret)
  const infoBytes = new TextEncoder().encode(info)
  const saltBytes = new TextEncoder().encode(salt)
  const key = await crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HKDF', hash: 'SHA-256' },
    false,
    ['deriveBits']
  )
  const digest = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: infoBytes },
    key,
    256
  )
  const out = new Uint8Array(digest)
  return Array.from(out).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export interface PairingContext {
  /** SHA-256 hex of the secret; also used as the genesis event id later. */
  groupId: string
  /** Temporary Trystero room id. */
  roomId: string
  /** Trystero room password (hex string). */
  roomPassword: string
  /** HKDF-derived payloadKey (hex). */
  payloadKey: string
  /** HKDF-derived mailbox topic (hex). */
  mailboxTopic: string
}

/**
 * Build the four opaque keys from an arbitrary secret.
 */
export async function derivePairingContext(secret: string): Promise<PairingContext> {
  const secretBytes = new TextEncoder().encode(secret)
  const groupId = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', secretBytes)))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

  return {
    groupId,
    roomId: await hkdfExtract(secret, 'roomId'),
    roomPassword: await hkdfExtract(secret, 'roomPassword'),
    payloadKey: await hkdfExtract(secret, 'payloadKey'),
    mailboxTopic: await hkdfExtract(secret, 'mailboxTopic'),
  }
}