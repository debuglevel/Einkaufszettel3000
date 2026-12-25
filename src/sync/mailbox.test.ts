import { describe, it, expect } from 'vitest'
import { finalizeEvent, type Event } from 'nostr-tools/pure'
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  chunkText,
  readMailboxEvents,
  expirationIso,
  type MailboxBody,
} from './mailbox'
import { createTestDevice, makeChatMessageOp, TEST_NOW_MS } from '../domain/testing'
import { bytesToHex } from '../lib/hex'

const TOPIC = 'mailbox-topic-1'
const PAYLOAD_KEY = bytesToHex(new Uint8Array(32).fill(7))

interface MailboxEventOptions {
  topic?: string
  device: { secretKey: Uint8Array }
}

async function makeMailboxEvent(body: MailboxBody, opts: MailboxEventOptions): Promise<Event> {
  const ciphertext = await aesGcmEncrypt(JSON.stringify(body), PAYLOAD_KEY)
  return finalizeEvent(
    {
      kind: 30078,
      tags: [
        ['d', '0'],
        ['t', opts.topic ?? TOPIC],
        ['expiration', expirationIso()],
      ],
      content: ciphertext,
      created_at: Math.floor(TEST_NOW_MS / 1000),
    },
    opts.device.secretKey,
  )
}

describe('mailbox AES-GCM helpers', () => {
  it('encrypts and decrypts the same plaintext', async () => {
    const plaintext = JSON.stringify({ ops: ['op1', 'op2'], control: [] })
    const ciphertext = await aesGcmEncrypt(plaintext, PAYLOAD_KEY)
    expect(ciphertext).not.toContain('ops')
    expect(await aesGcmDecrypt(ciphertext, PAYLOAD_KEY)).toBe(plaintext)
  })

  it('rejects a wrong payload key and malformed ciphertext', async () => {
    const ciphertext = await aesGcmEncrypt('hello', PAYLOAD_KEY)
    const wrongKey = bytesToHex(new Uint8Array(32).fill(9))
    await expect(aesGcmDecrypt(ciphertext, wrongKey)).rejects.toThrow()
    await expect(aesGcmDecrypt('not-a-ciphertext', PAYLOAD_KEY)).rejects.toThrow()
  })

  it('chunks text by byte length and rejoins', () => {
    const text = 'x'.repeat(60)
    const chunks = chunkText(text, 24)
    expect(chunks).toHaveLength(3)
    expect(chunks.join('')).toBe(text)
  })
})

describe('readMailboxEvents', () => {
  it('extracts verified ops from mailbox events', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const event = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device })
    const ops = await readMailboxEvents([event], TOPIC, PAYLOAD_KEY)
    expect(ops).toEqual([op])
  })

  it('ignores events for other topics', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const event = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device, topic: 'other-topic' })
    expect(await readMailboxEvents([event], TOPIC, PAYLOAD_KEY)).toEqual([])
  })

  it('ignores tampered events', async () => {
    const device = createTestDevice()
    const op = makeChatMessageOp(device, 1, 0, 'msg-1', 'Hallo!')
    const event = await makeMailboxEvent({ ops: [JSON.stringify(op)], control: [] }, { device })
    // JSON round-trip drops nostr-tools' cached verification symbol.
    const tampered = JSON.parse(JSON.stringify({ ...event, sig: 'ff'.repeat(64) })) as Event
    expect(await readMailboxEvents([tampered], TOPIC, PAYLOAD_KEY)).toEqual([])
  })

  it('reassembles multiple chunks regardless of arrival order', async () => {
    const device = createTestDevice()
    const op1 = makeChatMessageOp(device, 1, 0, 'msg-1', 'Eins')
    const op2 = makeChatMessageOp(device, 2, 1, 'msg-2', 'Zwei')
    const plaintext = JSON.stringify({ ops: [JSON.stringify(op1), JSON.stringify(op2)] })
    const chunks = chunkText(plaintext, 24)
    const events: Event[] = []
    for (const [index, chunk] of chunks.entries()) {
      const ciphertext = await aesGcmEncrypt(chunk, PAYLOAD_KEY)
      const event = finalizeEvent(
        {
          kind: 30078,
          tags: [
            ['d', String(index)],
            ['t', TOPIC],
            ['expiration', expirationIso()],
          ],
          content: ciphertext,
          created_at: Math.floor(TEST_NOW_MS / 1000),
        },
        device.secretKey,
      )
      events.push(event)
    }
    expect(events).toHaveLength(chunks.length)
    // Reverse arrival order; reassembly must sort by chunk index.
    const ops = await readMailboxEvents([...events].reverse(), TOPIC, PAYLOAD_KEY)
    expect(ops).toEqual([op1, op2])
  })
})
