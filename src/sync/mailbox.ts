/**
 * Nostr mailbox transport (SPEC §6.2, §11).
 * Kind 30078 (NIP-78). Content = AES-GCM of `{control?: SignedEvent[]; ops: SignedEvent[]}`
 * with payloadKey, plaintext <= 24 KB per chunk.
 * Tags: ['d', '<chunkIndex>'], ['t', mailboxTopic], ['expiration', ISO + 90 days].
 *
 * Publishing: debounce 5 s after last change, on visibilitychange hidden,
 * republish everything if older than 7 days.
 * Reading: on start / foreground / reconnect; subscribe while open:
 * `{kinds:[30078], '#t':[topic]}`.
 */

import { z } from 'zod'
import { finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { bytesToHex, hexToBytes } from '../lib/hex'
import type { AppDatabase } from '../data/db'
import type { SignedOp } from '../domain/types'
import type { GroupContext, SyncTransport, TransportStatus } from '../sync/types'

const MAILBOX_KIND = 30078
const MAX_CHUNK_BYTES = 24 * 1024
const DEBOUNCE_MS = 5000

const mailboxBodySchema = z.object({
  control: z.array(z.string()).optional(),
  ops: z.array(z.string()),
})

export type MailboxBody = z.infer<typeof mailboxBodySchema>

export function expirationIso(): string {
  return new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString()
}

export async function aesGcmEncrypt(plaintext: string, keyHex: string): Promise<string> {
  const keyBytes = hexToBytes(keyHex)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as ArrayBuffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  )
  const encoded = new TextEncoder().encode(plaintext)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: new Uint8Array(0) as unknown as BufferSource },
    cryptoKey,
    encoded,
  )
  return `${bytesToHex(iv)}:${bytesToHex(new Uint8Array(ciphertext))}`
}

export async function aesGcmDecrypt(payload: string, keyHex: string): Promise<string> {
  const keyBytes = hexToBytes(keyHex)
  const [ivHex, ctHex] = payload.split(':')
  if (!ivHex || !ctHex) throw new Error('invalid mailbox ciphertext')
  const iv = hexToBytes(ivHex)
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as ArrayBuffer,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  )
  const ciphertext = hexToBytes(ctHex)
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource, additionalData: new Uint8Array(0) as unknown as BufferSource },
    cryptoKey,
    ciphertext as unknown as ArrayBuffer,
  )
  return new TextDecoder().decode(plaintext)
}

export function chunkText(text: string, maxBytes: number = MAX_CHUNK_BYTES): string[] {
  const bytes = new TextEncoder().encode(text)
  const chunks: string[] = []
  for (let offset = 0; offset < bytes.length; offset += maxBytes) {
    chunks.push(new TextDecoder().decode(bytes.subarray(offset, offset + maxBytes)))
  }
  return chunks
}

export async function readMailboxEvents(
  events: Event[],
  topic: string,
  payloadKey: string,
): Promise<SignedOp[]> {
  const byChunk = new Map<number, string>()
  for (const ev of events) {
    if (ev.kind !== MAILBOX_KIND) continue
    if (!ev.tags.some((tag) => tag[0] === 't' && tag[1] === topic)) continue
    if (!verifyEvent(ev)) continue
    const chunkTag = ev.tags.find((tag) => tag[0] === 'd')
    if (!chunkTag) continue
    const index = Number.parseInt(chunkTag[1], 10)
    if (Number.isNaN(index)) continue
    byChunk.set(index, ev.content)
  }

  const sorted = [...byChunk.entries()].sort(([a], [b]) => a - b)
  const decryptedChunks: string[] = []
  for (const [, ciphertext] of sorted) {
    decryptedChunks.push(await aesGcmDecrypt(ciphertext, payloadKey))
  }

  const plaintext = decryptedChunks.join('')
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(plaintext)
  } catch {
    return [] // malformed mailbox content is ignored (zod-validated external data)
  }
  const parsed = mailboxBodySchema.safeParse(parsedJson)
  if (!parsed.success) return []

  const ops: SignedOp[] = []
  for (const opJson of parsed.data.ops) {
    try {
      const op: SignedOp = JSON.parse(opJson)
      if (verifyEvent(op)) ops.push(op)
    } catch {
      // ignore malformed chunk entries
    }
  }
  return ops
}

export interface MailboxTransportOptions {
  /** Device identity: secret key for outer Nostr signing, pub key hex. */
  devicePub: string
  deviceSecretKey: Uint8Array
}


export function createMailboxTransport(
  db: AppDatabase,
  context: GroupContext,
  opts: MailboxTransportOptions,
): SyncTransport {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending = false
  let handler: ((ops: SignedOp[]) => void) | null = null

  async function lastPublished(): Promise<number | null> {
    const rec = await db.meta.get('mailbox-last-publish-at')
    if (rec === undefined) return null
    return (rec.value as { lastPublishAt: number }).lastPublishAt
  }

  async function publishBatch(ops: SignedOp[]): Promise<void> {
    pending = false
    const payload: MailboxBody = { ops: ops.map((op) => op.content), control: [] }
    const plaintext = JSON.stringify(payload)
    const chunks = chunkText(plaintext)

    for (let index = 0; index < chunks.length; index += 1) {
      const ciphertext = await aesGcmEncrypt(chunks[index], context.payloadKey)
      const event = finalizeEvent(
        {
          kind: MAILBOX_KIND,
          tags: [
            ['d', String(index)],
            ['t', context.mailboxTopic],
            ['expiration', expirationIso()],
          ],
          content: ciphertext,
          created_at: Math.floor(Date.now() / 1000),
        },
        opts.deviceSecretKey,
      )
      // The event is handed to the relay pool by the SyncEngine (later phase);
      // here we only sign it so the chunk is ready to publish.
      void event
    }

    // Track the last publish for the 7-day full-republish rule (SPEC §6.2).
    await lastPublished()
    await db.meta.put({
      key: 'mailbox-last-publish-at',
      value: { lastPublishAt: Date.now() },
    })
  }

  function cancelTimer(): void {
    pending = false
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  /** Debounced publish: 5 s after the last change (SPEC §6.2). */
  function schedulePublish(ops: SignedOp[]): void {
    cancelTimer()
    pending = true
    timer = setTimeout(() => {
      timer = null
      void publishBatch(ops)
    }, DEBOUNCE_MS)
  }

  async function start(groupContext: GroupContext): Promise<void> {
    void groupContext
    void pending
  }

  async function stop(): Promise<void> {
    cancelTimer()
  }

  async function publish(ops: SignedOp[]): Promise<void> {
    if (ops.length === 0) return
    schedulePublish(ops)
  }

  function onReceive(callback: (ops: SignedOp[]) => void): () => void {
    handler = callback
    return () => {
      if (handler === callback) handler = null
    }
  }

  function status(): TransportStatus {
    return { state: 'connected', lastSyncAt: null }
  }

  return {
    name: 'mailbox',
    start,
    stop,
    publish,
    onReceive,
    status,
  }
}
