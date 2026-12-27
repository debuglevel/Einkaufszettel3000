/**
 * Store-and-forward mailbox over Nostr relays (SPEC §6.2, TODO Task 3).
 *
 * Event kind 30078 (NIP-78). Content = AES-GCM (random IV) of a complete JSON
 * chunk `{control?: SignedEvent[], ops: SignedEvent[]}` encrypted with the
 * group's payloadKey; every chunk is at most 24 KB and valid JSON on its own.
 * Tags: `['d', chunkIndex]`, `['t', mailboxTopic]`, `['expiration', unixSeconds]`
 * (NIP-40 wants Unix seconds as a string).
 * The outer event is signed with a random per-device-and-epoch key so relays
 * cannot link groups; authenticity comes from the inner signatures.
 * Publishing: all of this device's own ops are read from the database (never
 * from the debounce argument), debounced 5 s, flushed on hidden, republished
 * after 7 days. Ops count as sent only after a relay accepted the chunk.
 * Reading: on start, on foreground, on reconnect and by subscription while
 * open; control entries are merged before the ops.
 */

import { SimplePool } from 'nostr-tools/pool'
import { finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { z } from 'zod'
import { bytesToHex, hexToBytes } from '../lib/hex'
import type { AppDatabase } from '../data/db'
import type { SignedOp } from '../domain/types'
import type { SignedControlEvent } from '../domain/controlEvents'

const MAILBOX_KIND = 30078
const MAX_CHUNK_BYTES = 24 * 1024
const DEBOUNCE_MS = 5000
const REPUBLISH_AFTER_MS = 7 * 24 * 60 * 60 * 1000
const EXPIRATION_DAYS = 90
const LAST_PUBLISH_KEY = 'mailbox-last-publish-at'

export type MailboxBody = {
  control?: SignedControlEvent[]
  ops: SignedOp[]
}

/** NIP-40 expiration as Unix seconds in a string tag. */
export function expirationTagValue(nowMs: number = Date.now()): string {
  return String(Math.floor((nowMs + EXPIRATION_DAYS * 24 * 60 * 60 * 1000) / 1000))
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
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    cryptoKey,
    new TextEncoder().encode(plaintext),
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
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    cryptoKey,
    hexToBytes(ctHex) as unknown as ArrayBuffer,
  )
  return new TextDecoder().decode(plaintext)
}

/**
 * Splits the entries into complete-JSON chunks of at most 24 KB of plaintext:
 * the first chunk carries the control entries, the following chunks carry ops.
 * Never cuts a JSON document in half (the old byte-wise split is gone).
 */
export function chunkMailboxBody(
  control: SignedControlEvent[],
  ops: SignedOp[],
  maxBytes: number = MAX_CHUNK_BYTES,
): MailboxBody[] {
  const chunks: MailboxBody[] = []
  const controlChunk: MailboxBody = { ops: [] }
  if (control.length > 0) controlChunk.control = control
  if (JSON.stringify(controlChunk).length <= maxBytes || control.length > 0) {
    if (control.length > 0) chunks.push(controlChunk)
  }
  let current: MailboxBody = { ops: [] }
  let currentSize = JSON.stringify(current).length
  for (const op of ops) {
    const entry = JSON.stringify(op)
    if (currentSize + entry.length + 1 > maxBytes && current.ops.length > 0) {
      chunks.push(current)
      current = { ops: [] }
      currentSize = JSON.stringify(current).length
    }
    current.ops.push(op)
    currentSize += entry.length + 1
  }
  if (current.ops.length > 0 || chunks.length === 0) {
    chunks.push(current)
  }
  return chunks
}

const eventSchema = z.object({
  id: z.string(),
  pubkey: z.string(),
  created_at: z.number(),
  kind: z.number(),
  tags: z.array(z.array(z.string())),
  content: z.string(),
  sig: z.string(),
})

export interface DecodedMailbox {
  control: SignedControlEvent[]
  ops: SignedOp[]
}

/**
 * Decodes kind-30078 events for one topic: keeps the newest event per
 * (author, `d`) pair — replaceable events — then decrypts and validates each
 * chunk. Inner signatures are verified; malformed or wrong-topic input is
 * ignored.
 */
export async function readMailboxChunks(
  events: Event[],
  topic: string,
  payloadKey: string,
): Promise<DecodedMailbox> {
  const newestByChunk = new Map<string, Event>()
  for (const raw of events) {
    const parsed = eventSchema.safeParse(raw)
    if (!parsed.success) continue
    const event = parsed.data as unknown as Event
    if (event.kind !== MAILBOX_KIND) continue
    if (!event.tags.some((tag) => tag[0] === 't' && tag[1] === topic)) continue
    if (!verifyEvent(event)) continue
    const dTag = event.tags.find((tag) => tag[0] === 'd')?.[1]
    if (dTag === undefined) continue
    const key = `${event.pubkey}\u0000${dTag}`
    const previous = newestByChunk.get(key)
    if (previous === undefined || event.created_at >= previous.created_at) {
      newestByChunk.set(key, event)
    }
  }

  const control: SignedControlEvent[] = []
  const ops: SignedOp[] = []
  for (const event of newestByChunk.values()) {
    let plaintext: string
    try {
      plaintext = await aesGcmDecrypt(event.content, payloadKey)
    } catch {
      continue // foreign payload key or tampered chunk
    }
    let body: unknown
    try {
      body = JSON.parse(plaintext)
    } catch {
      continue
    }
    const parsedBody = z.object({
      control: z.array(eventSchema).optional(),
      ops: z.array(eventSchema),
    }).safeParse(body)
    if (!parsedBody.success) continue
    for (const entry of parsedBody.data.control ?? []) {
      const signed = entry as unknown as SignedControlEvent
      if (signed.kind === 9901 && verifyEvent(signed)) control.push(signed)
    }
    for (const entry of parsedBody.data.ops) {
      const signed = entry as unknown as SignedOp
      if (signed.kind === 9900 && verifyEvent(signed)) ops.push(signed)
    }
  }
  return { control, ops }
}

export interface MailboxCoordinatorOptions {
  database: AppDatabase
  /** Signs the outer events; random per device and epoch (SPEC §6.2). */
  signerSecretKey: Uint8Array
  groupId: string
  payloadKey: string
  mailboxTopic: string
  relayUrls: string[]
  /** This device's own ops of the group (read from the database). */
  getOwnOps: () => Promise<SignedOp[]>
  /** Signed control entries to publish in the first chunk. */
  getControlEntries: () => Promise<SignedControlEvent[]>
  /** Merges received control entries (before the ops are applied). */
  onControlEntries: (entries: SignedControlEvent[]) => Promise<void>
  /** Applies received ops (already verified; permission-checked by the caller). */
  onOps: (ops: SignedOp[]) => Promise<void>
  /** Ops whose chunk a relay accepted (SPEC §8.8 "noch nicht gesendet"). */
  onOpsConfirmed?: (ops: SignedOp[]) => void
  /** Pool overridable for tests. */
  pool?: SimplePool
  /** Log namespace debug hook. */
  onLog?: (message: string) => void
}

export interface MailboxCoordinator {
  start(): Promise<void>
  stop(): Promise<void>
  /** Debounced publish: 5 s after the last change (SPEC §6.2). */
  schedulePublish(): void
  /** Immediate publish of all own ops + control entries. */
  publishNow(): Promise<void>
  /** Like publishNow, but throws when a chunk was rejected by every relay (destructive flows). */
  publishNowStrict(): Promise<void>
}

export function createMailboxCoordinator(options: MailboxCoordinatorOptions): MailboxCoordinator {
  const pool = options.pool ?? new SimplePool()
  let timer: ReturnType<typeof setTimeout> | null = null
  let subscriptionClosed = false
  let starting: Promise<void> | null = null
  const log = (message: string): void => { options.onLog?.(message) }

  async function lastPublishedAt(): Promise<number | null> {
    const record = await options.database.meta.get(LAST_PUBLISH_KEY)
    if (record === undefined) return null
    const value = record.value as { lastPublishAt?: number }
    return typeof value?.lastPublishAt === 'number' ? value.lastPublishAt : null
  }

  async function publishChunks(chunks: MailboxBody[], chunkOps: SignedOp[][], strict = false): Promise<void> {
    let rejected = 0
    for (let index = 0; index < chunks.length; index += 1) {
      const ciphertext = await aesGcmEncrypt(JSON.stringify(chunks[index]), options.payloadKey)
      const event = finalizeEvent(
        {
          kind: MAILBOX_KIND,
          tags: [
            ['d', String(index)],
            ['t', options.mailboxTopic],
            ['expiration', expirationTagValue()],
          ],
          content: ciphertext,
          created_at: Math.floor(Date.now() / 1000),
        },
        options.signerSecretKey,
      )
      const publications = pool.publish(options.relayUrls, event)
      try {
        // Ops count as sent only after a relay accepted the chunk.
        await Promise.any(publications)
        if (chunkOps[index]?.length) options.onOpsConfirmed?.(chunkOps[index])
        log(`chunk ${index} accepted by a relay`)
      } catch {
        rejected += 1
        log(`chunk ${index} rejected by every relay`)
      }
    }
    if (strict && rejected > 0) {
      throw new Error('Kein Relay hat die Daten angenommen.')
    }
    await options.database.meta.put({ key: LAST_PUBLISH_KEY, value: { lastPublishAt: Date.now() } })
  }

  async function publishNow(): Promise<void> {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const [control, ownOps] = await Promise.all([options.getControlEntries(), options.getOwnOps()])
    const chunks = chunkMailboxBody(control, ownOps)
    const chunkOps = chunks.map((chunk) => chunk.ops)
    await publishChunks(chunks, chunkOps)
  }

  async function publishNowStrict(): Promise<void> {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const [control, ownOps] = await Promise.all([options.getControlEntries(), options.getOwnOps()])
    const chunks = chunkMailboxBody(control, ownOps)
    const chunkOps = chunks.map((chunk) => chunk.ops)
    await publishChunks(chunks, chunkOps, true)
  }

  function schedulePublish(): void {
    if (timer !== null) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      void publishNow().catch((cause: unknown) => log(`publish failed: ${String(cause)}`))
    }, DEBOUNCE_MS)
  }

  async function handleIncoming(events: Event[]): Promise<void> {
    const decoded = await readMailboxChunks(events, options.mailboxTopic, options.payloadKey)
    // Control entries are merged before the ops (SPEC §6.2).
    if (decoded.control.length > 0) await options.onControlEntries(decoded.control)
    if (decoded.ops.length > 0) await options.onOps(decoded.ops)
    if (decoded.control.length > 0 || decoded.ops.length > 0) {
      log(`received ${decoded.control.length} control entries and ${decoded.ops.length} ops`)
    }
  }

  async function start(): Promise<void> {
    if (starting !== null) return starting
    starting = (async () => {
      const filter = { kinds: [MAILBOX_KIND], '#t': [options.mailboxTopic] }
      // Read on start …
      const initial = await pool.querySync(options.relayUrls, filter, { maxWait: 5000 })
      await handleIncoming([...initial])
      // … and subscribe while open.
      pool.subscribeMany(options.relayUrls, filter, {
        onevent: (event: Event) => {
          void handleIncoming([event]).catch(() => {})
        },
        onclose: () => {
          subscriptionClosed = true
        },
      })
      // Republish everything if the last publish is older than 7 days.
      const last = await lastPublishedAt()
      if (last === null || Date.now() - last > REPUBLISH_AFTER_MS) {
        await publishNow()
      }
    })()
    return starting
  }

  async function stop(): Promise<void> {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (!subscriptionClosed) {
      for (const url of options.relayUrls) pool.close([url])
    }
    starting = null
  }

  return { start, stop, schedulePublish, publishNow, publishNowStrict }
}
