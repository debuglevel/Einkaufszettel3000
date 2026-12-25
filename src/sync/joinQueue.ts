/**
 * Join-request queue (SPEC §7.2/§7.3): the joiner stores a request encrypted
 * with an AES-GCM key that both sides derive from the invitation secret (the
 * epoch key embedded in the join link) via HKDF. The approver side decrypts
 * the queue with its own epoch key and shows the requests with the shared
 * 4-character confirmation code.
 */

import { z } from 'zod'
import type { AppDatabase } from '../data/db'
import { bytesToHex, hexToBytes } from '../lib/hex'
import { confirmationCode, encodeJoinPayload } from './join'
import type { JoinPayload } from './join'

const JOIN_REQUESTS_KEY = 'join-requests'

export interface PendingJoinRequest {
  requestId: string
  /** SHA-256 hex of the encoded join payload; identifies the invite entry. */
  inviteId: string
  joinerPublicKey: string
  /** Member name; null for device joins (the member already exists). */
  name: string | null
  deviceName: string
  kind: 'device' | 'person'
  code: string
  submittedAtMs: number
}

const joinRequestSchema = z.object({
  requestId: z.string().min(1),
  inviteId: z.string().regex(/^[0-9a-f]{64}$/),
  joinerPublicKey: z.string().regex(/^[0-9a-f]{64}$/),
  name: z.string().min(1).max(100).nullable(),
  deviceName: z.string().min(1).max(100),
  kind: z.enum(['device', 'person']),
  submittedAtMs: z.number().int().positive(),
})

const storedJoinRequestEnvelopeSchema = z.object({
  requestId: z.string().min(1),
  ivHex: z.string().regex(/^[0-9a-f]{24}$/),
  ciphertextHex: z.string().regex(/^[0-9a-f]+$/),
})

type StoredJoinRequestEnvelope = z.infer<typeof storedJoinRequestEnvelopeSchema>

async function deriveJoinRequestKey(secretHex: string): Promise<CryptoKey> {
  const secret = hexToBytes(secretHex)
  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    secret as unknown as ArrayBuffer,
    { name: 'HKDF', hash: 'SHA-256' },
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('joinRequestKey') },
    hkdfKey,
    256,
  )
  return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

async function encryptJoinRequestJson(secretHex: string, json: string): Promise<{ ivHex: string; ciphertextHex: string }> {
  const key = await deriveJoinRequestKey(secretHex)
  const initializationVector = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: initializationVector },
    key,
    new TextEncoder().encode(json),
  )
  return { ivHex: bytesToHex(initializationVector), ciphertextHex: bytesToHex(new Uint8Array(ciphertext)) }
}

async function decryptJoinRequestJson(secretHex: string, envelope: StoredJoinRequestEnvelope): Promise<string> {
  const key = await deriveJoinRequestKey(secretHex)
  const initializationVector = new Uint8Array(hexToBytes(envelope.ivHex))
  const ciphertext = new Uint8Array(hexToBytes(envelope.ciphertextHex))
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: initializationVector },
    key,
    ciphertext,
  )
  return new TextDecoder().decode(plaintext)
}

/** SHA-256 hex of a string (used for deterministic invite ids). */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return bytesToHex(new Uint8Array(digest))
}

async function readEnvelopes(database: AppDatabase): Promise<StoredJoinRequestEnvelope[]> {
  const stored = await database.meta.get(JOIN_REQUESTS_KEY)
  if (stored === undefined || !Array.isArray(stored.value)) return []
  return stored.value.flatMap((entry) => {
    const parsed = storedJoinRequestEnvelopeSchema.safeParse(entry)
    return parsed.success ? [parsed.data] : []
  })
}

async function writeEnvelopes(database: AppDatabase, envelopes: StoredJoinRequestEnvelope[]): Promise<void> {
  await database.meta.put({ key: JOIN_REQUESTS_KEY, value: envelopes })
}


/**
 * Submit a join request (joiner side, SPEC §7.2): validates the link payload
 * (zod + expiry), then stores the request — encrypted with a key derived from
 * the invitation secret — in the shared queue. The request names this device's
 * public key; both sides show the same 4-character confirmation code.
 */
export async function submitJoinRequest(
  database: AppDatabase,
  joinerDevicePub: string,
  payload: JoinPayload,
  input: { name: string; deviceName: string },
  now: () => number = Date.now,
): Promise<{ requestId: string; code: string }> {
  const name = input.name.trim()
  const deviceName = input.deviceName.trim()
  if (payload.kind === 'person' && name.length === 0) {
    throw new Error('Bitte gib deinen Namen ein.')
  }
  if (deviceName.length === 0) {
    throw new Error('Bitte gib einen Gerätenamen ein.')
  }
  if (payload.expiresAt <= now()) {
    throw new Error('Dieser Einladungslink ist abgelaufen.')
  }
  const requestId = crypto.randomUUID()
  const request = {
    requestId,
    // Same derivation as `createInvite` (sha256 of the encoded join payload),
    // so the approver can match the request to its `invite.create` entry.
    inviteId: await sha256Hex(encodeJoinPayload(payload)),
    joinerPublicKey: joinerDevicePub,
    name: payload.kind === 'person' ? name : null,
    deviceName,
    kind: payload.kind,
    submittedAtMs: now(),
  }
  const envelope = await encryptJoinRequestJson(payload.epochKey, JSON.stringify(request))
  const envelopes = await readEnvelopes(database)
  envelopes.push({ requestId, ivHex: envelope.ivHex, ciphertextHex: envelope.ciphertextHex })
  await writeEnvelopes(database, envelopes)
  return { requestId, code: confirmationCode(joinerDevicePub) }
}

/**
 * Read the pending join requests (approver side): every queue entry is
 * decrypted with the approver's epoch key and zod-validated; entries that
 * cannot be decrypted with it (foreign secret) or are malformed are skipped.
 */
export async function readJoinRequests(database: AppDatabase, secretHex: string): Promise<PendingJoinRequest[]> {
  const envelopes = await readEnvelopes(database)
  const requests: PendingJoinRequest[] = []
  for (const envelope of envelopes) {
    let json: string
    try {
      json = await decryptJoinRequestJson(secretHex, envelope)
    } catch {
      continue
    }
    const parsed = joinRequestSchema.safeParse(JSON.parse(json) as unknown)
    if (!parsed.success) continue
    requests.push({ ...parsed.data, code: confirmationCode(parsed.data.joinerPublicKey) })
  }
  return requests
}

/** Remove a request from the queue (after approval or rejection). */
export async function removeJoinRequest(database: AppDatabase, requestId: string): Promise<void> {
  const envelopes = await readEnvelopes(database)
  await writeEnvelopes(database, envelopes.filter((envelope) => envelope.requestId !== requestId))
}
