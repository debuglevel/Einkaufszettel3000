import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  chunkMailboxBody,
  expirationTagValue,
  readMailboxChunks,
} from './mailbox'

const PAYLOAD_KEY = 'c'.repeat(64)
const TOPIC = 'd'.repeat(64)

function makeOp(seq: number, signerSecretKey: Uint8Array, groupId = 'group-1'): Event {
  return createSignedEvent(9900, JSON.stringify({
    groupId, seq, hlc: `${String(seq).padStart(15, '0')}-000000-${getPublicKey(signerSecretKey)}`,
    type: 'item.check', payload: { itemId: 'x' },
  }), signerSecretKey)
}

function createSignedEvent(kind: number, content: string, secretKey: Uint8Array): Event {
  return finalizeEvent({ kind, tags: [], content, created_at: Math.floor(Date.now() / 1000) }, secretKey)
}

function makeControlEvent(signerSecretKey: Uint8Array): Event {
  return createSignedEvent(9901, JSON.stringify({
    groupId: 'group-1', prevId: null, epoch: 0, type: 'genesis',
    payload: { type: 'genesis', ownerMemberId: 'm', ownerDevicePub: getPublicKey(signerSecretKey), groupName: 'G' },
  }), signerSecretKey)
}

describe('expiration tag (NIP-40, TODO Task 3)', () => {
  it('uses unix seconds as a string, 90 days out', () => {
    const now = Date.UTC(2026, 0, 2, 10, 0, 0)
    expect(expirationTagValue(now)).toBe(String(Math.floor((now + 90 * 24 * 60 * 60 * 1000) / 1000)))
  })
})

describe('chunkMailboxBody', () => {
  it('splits ops into chunks that are each valid JSON and stay within the limit', () => {
    const signer = generateSecretKey()
    const ops = Array.from({ length: 40 }, (_, index) => makeOp(index + 1, signer))
    const control = [makeControlEvent(signer)]
    const chunks = chunkMailboxBody(control, ops, 2048)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks[0]?.control).toHaveLength(1)
    const totalOps = chunks.reduce((sum, chunk) => sum + chunk.ops.length, 0)
    expect(totalOps).toBe(ops.length)
    for (const chunk of chunks) {
      const json = JSON.stringify(chunk)
      expect(json.length).toBeLessThanOrEqual(2048)
      expect(() => JSON.parse(json)).not.toThrow()
    }
  })

  it('keeps one chunk when everything fits', () => {
    const signer = generateSecretKey()
    const chunks = chunkMailboxBody([], [makeOp(1, signer)])
    expect(chunks).toHaveLength(1)
    expect(chunks[0]?.ops).toHaveLength(1)
  })
})

describe('readMailboxChunks', () => {
  it('decrypts, verifies and returns control entries and ops', async () => {
    const signer = generateSecretKey()
    const control = [makeControlEvent(signer)]
    const ops = [makeOp(1, signer), makeOp(2, signer)]
    const chunks = chunkMailboxBody(control, ops)
    const outerKey = generateSecretKey()
    const encrypted = await Promise.all(chunks.map((chunk) => aesGcmEncrypt(JSON.stringify(chunk), PAYLOAD_KEY)))
    // The content is signed, so it is encrypted before the outer event is finalized.
    const events = chunks.map((_, index) => finalizeEvent({
      kind: 30078,
      tags: [['d', String(index)], ['t', TOPIC], ['expiration', expirationTagValue()]],
      content: encrypted[index] as string,
      created_at: Math.floor(Date.now() / 1000),
    }, outerKey))

    const decoded = await readMailboxChunks(events, TOPIC, PAYLOAD_KEY)
    expect(decoded.control).toHaveLength(1)
    expect(decoded.ops).toHaveLength(2)
    expect(decoded.ops.every((op) => verifyEvent(op))).toBe(true)
  })

  it('ignores wrong-topic, tampered and unsigned chunks', async () => {
    const signer = generateSecretKey()
    const bodyChunk = chunkMailboxBody([], [makeOp(1, signer)])[0]
    const ciphertext = await aesGcmEncrypt(JSON.stringify(bodyChunk), PAYLOAD_KEY)
    const outerKey = generateSecretKey()
    const wrongTopic = finalizeEvent({
      kind: 30078, tags: [['d', '0'], ['t', 'f'.repeat(64)], ['expiration', expirationTagValue()]],
      content: ciphertext, created_at: 1,
    }, outerKey)
    const tampered = finalizeEvent({
      kind: 30078, tags: [['d', '0'], ['t', TOPIC], ['expiration', expirationTagValue()]],
      content: ciphertext.slice(0, -4) + '0000', created_at: 2,
    }, outerKey)
    const unsigned = { kind: 30078, tags: [['d', '0'], ['t', TOPIC]], content: ciphertext, created_at: 3, pubkey: getPublicKey(outerKey), id: 'x', sig: 'y' } as unknown as Event

    const decoded = await readMailboxChunks([wrongTopic, tampered, unsigned], TOPIC, PAYLOAD_KEY)
    expect(decoded.control).toEqual([])
    expect(decoded.ops).toEqual([])
  })

  it('keeps the newest chunk per author and d tag', async () => {
    const signer = generateSecretKey()
    const olderChunk = chunkMailboxBody([], [makeOp(1, signer)])[0]
    const newerChunk = chunkMailboxBody([], [makeOp(2, signer)])[0]
    const outerKey = generateSecretKey()
    const older = finalizeEvent({ kind: 30078, tags: [['d', '0'], ['t', TOPIC]], content: await aesGcmEncrypt(JSON.stringify(olderChunk), PAYLOAD_KEY), created_at: 100 }, outerKey)
    const newer = finalizeEvent({ kind: 30078, tags: [['d', '0'], ['t', TOPIC]], content: await aesGcmEncrypt(JSON.stringify(newerChunk), PAYLOAD_KEY), created_at: 200 }, outerKey)
    const decoded = await readMailboxChunks([older, newer], TOPIC, PAYLOAD_KEY)
    expect(decoded.ops).toHaveLength(1)
    expect(JSON.parse(decoded.ops[0]?.content ?? '{}').seq).toBe(2)
  })

  it('decrypts with aesGcmEncrypt round-trip and rejects a foreign key', async () => {
    const ciphertext = await aesGcmEncrypt('hallo', PAYLOAD_KEY)
    expect(await aesGcmDecrypt(ciphertext, PAYLOAD_KEY)).toBe('hallo')
    await expect(aesGcmDecrypt(ciphertext, 'e'.repeat(64))).rejects.toThrow()
  })
})
