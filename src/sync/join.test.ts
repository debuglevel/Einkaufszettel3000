import { describe, expect, it } from 'vitest'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { z } from 'zod'
import {
  buildJoinLink,
  confirmationCode,
  decodeJoinPayload,
  decryptWelcome,
  encryptWelcome,
  encodeJoinPayload,
} from './join'

const hex64 = (length: number) => {
  let value = ''
  for (let index = 0; index < length; index += 1) {
    value += Math.floor(Math.random() * 16).toString(16)
  }
  return value
}

describe('join link (SPEC §7)', () => {
  it('round-trips a device join payload', () => {
    const payload = {
      groupId: hex64(64),
      secret: hex64(64),
      kind: 'device' as const,
      expiresAt: 1234567890,
    }
    const encoded = encodeJoinPayload(payload)
    const decoded = decodeJoinPayload(encoded)
    expect(decoded).toEqual(payload)
  })

  it('builds a full link with the #/join/ fragment', () => {
    const payload = {
      groupId: hex64(64),
      secret: hex64(64),
      kind: 'device' as const,
      expiresAt: 1234567890,
    }
    const link = buildJoinLink('https://example.org/', payload)
    expect(link.startsWith('https://example.org#/join/')).toBe(true)
    expect(decodeJoinPayload(link.split('#')[1] ?? '')).toEqual(payload)
  })

  it('rejects malformed fragments', () => {
    expect(decodeJoinPayload('not-base64!')).toBeNull()
    expect(decodeJoinPayload('')).toBeNull()
  })

  it('rejects a payload with a wrong secret length (no epoch key in the link, §7)', () => {
    const payload = {
      groupId: hex64(64),
      secret: 'short',
      kind: 'device' as const,
      expiresAt: 1234567890,
    }
    expect(() => encodeJoinPayload(payload)).toThrow()
  })
})

describe('confirmation code (SPEC §7.3)', () => {
  it('derives the same 4-character code on both sides', () => {
    const joinerSecretKey = generateSecretKey()
    const joinerPublicKey = getPublicKey(joinerSecretKey)
    expect(confirmationCode(joinerPublicKey)).toBe(
      joinerPublicKey.toUpperCase().slice(0, 4),
    )
    expect(confirmationCode(joinerPublicKey)).toHaveLength(4)
  })
})

describe('welcome payload (SPEC §7.4)', () => {
  const welcomeSchema = z.object({
    controlHead: z.string(),
    epochKey: z.string().regex(/^[0-9a-f]{64}$/),
  })

  it('encrypts and decrypts a welcome between approver and joiner', () => {
    const approverSecretKey = generateSecretKey()
    const joinerSecretKey = generateSecretKey()
    const joinerPublicKey = getPublicKey(joinerSecretKey)
    const approverPublicKey = getPublicKey(approverSecretKey)

    const welcome = { controlHead: hex64(64), epochKey: hex64(64) }
    const ciphertext = encryptWelcome(approverSecretKey, joinerPublicKey, welcome)

    const decrypted = decryptWelcome(joinerSecretKey, approverPublicKey, ciphertext, welcomeSchema)
    expect(decrypted).toEqual(welcome)
  })

  it('fails to decrypt with a mismatched signer', () => {
    const approverSecretKey = generateSecretKey()
    const otherSecretKey = generateSecretKey()
    const joinerSecretKey = generateSecretKey()
    const joinerPublicKey = getPublicKey(joinerSecretKey)
    const otherPublicKey = getPublicKey(otherSecretKey)

    const welcome = { controlHead: hex64(64), epochKey: hex64(64) }
    const ciphertext = encryptWelcome(approverSecretKey, joinerPublicKey, welcome)

    expect(() =>
      decryptWelcome(joinerSecretKey, otherPublicKey, ciphertext, welcomeSchema),
    ).toThrow()
  })
})