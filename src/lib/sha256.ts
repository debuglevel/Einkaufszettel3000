import { bytesToHex } from './hex'

/** SHA-256 of a UTF-8 string as hex (used for invite ids, SPEC §7.1). */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return bytesToHex(new Uint8Array(digest))
}
