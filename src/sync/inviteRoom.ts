/**
 * Trystero room for one invitation (SPEC §7.2–§7.4, TODO Task 2). The room id
 * and password are derived from the random invite **secret** of the link; the
 * join request travels encrypted with a key derived from the same secret, and
 * the welcome travels NIP-44-encrypted to the joiner's device key.
 */

import { joinRoom } from 'trystero'
import { z } from 'zod'
import { bytesToHex, hexToBytes } from '../lib/hex'

export interface JoinRequestPayload {
  requestId: string
  /** SHA-256 hex of the invite secret; matches the `invite.create` entry. */
  inviteId: string
  joinerPublicKey: string
  /** Member name; null for device joins (the member already exists). */
  name: string | null
  deviceName: string
  kind: 'device' | 'person'
  submittedAtMs: number
}

export interface WelcomeEnvelope {
  approverDevicePub: string
  /** NIP-44 ciphertext of the welcome payload (control chain + epoch key). */
  ciphertext: string
}

export interface InviteRoomHandle {
  sendRequest(request: JoinRequestPayload): Promise<void>
  sendWelcome(targetPeerId: string, envelope: WelcomeEnvelope): Promise<void>
  close(): Promise<void>
}

export interface InviteRoomOptions {
  secretHex: string
  appId: string
  /** Called for every decrypted, valid join request. */
  onRequest?: (request: JoinRequestPayload, peerId: string) => void
  /** Called for every received welcome envelope. */
  onWelcome?: (envelope: WelcomeEnvelope, peerId: string) => void
  /** Nostr signalling relay URLs; overridable for tests (SPEC §14). */
  relayUrls?: string[]
  /** Overridable for tests. */
  join?: typeof joinRoom
}

export const joinRequestSchema = z.object({
  requestId: z.string().min(1),
  inviteId: z.string().regex(/^[0-9a-f]{64}$/),
  joinerPublicKey: z.string().regex(/^[0-9a-f]{64}$/),
  name: z.string().min(1).max(100).nullable(),
  deviceName: z.string().min(1).max(100),
  kind: z.enum(['device', 'person']),
  submittedAtMs: z.number().int().positive(),
})

const requestEnvelopeSchema = z.object({
  requestId: z.string().min(1),
  ivHex: z.string().regex(/^[0-9a-f]{24}$/),
  ciphertextHex: z.string().regex(/^[0-9a-f]+$/),
})

const welcomeEnvelopeSchema = z.object({
  approverDevicePub: z.string().regex(/^[0-9a-f]{64}$/),
  ciphertext: z.string().min(1),
})

async function hkdfBits(secretHex: string, info: string, bits: number): Promise<Uint8Array> {
  const secret = hexToBytes(secretHex)
  const key = await crypto.subtle.importKey(
    'raw',
    secret as unknown as ArrayBuffer,
    { name: 'HKDF', hash: 'SHA-256' },
    false,
    ['deriveBits'],
  )
  const digest = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode(info) },
    key,
    bits,
  )
  return new Uint8Array(digest)
}

export interface InviteRoomKeys {
  roomId: string
  roomPassword: string
  requestKey: CryptoKey
}

/** Derives the invite room id, password and request encryption key (SPEC §7.2). */
export async function deriveInviteRoomKeys(secretHex: string): Promise<InviteRoomKeys> {
  const roomId = bytesToHex(await hkdfBits(secretHex, 'inviteRoomId', 256))
  const roomPassword = bytesToHex(await hkdfBits(secretHex, 'inviteRoomPassword', 256))
  const requestBits = await hkdfBits(secretHex, 'joinRequestKey', 256)
  const requestKey = await crypto.subtle.importKey('raw', requestBits as unknown as ArrayBuffer, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
  return { roomId, roomPassword, requestKey }
}

async function encryptJoinRequestJson(keys: InviteRoomKeys, json: string): Promise<{ requestId: string; ivHex: string; ciphertextHex: string }> {
  const requestId = JSON.parse(json) as { requestId: string }
  const initializationVector = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: initializationVector },
    keys.requestKey,
    new TextEncoder().encode(json),
  )
  return { requestId: requestId.requestId, ivHex: bytesToHex(initializationVector), ciphertextHex: bytesToHex(new Uint8Array(ciphertext)) }
}

async function decryptJoinRequestJson(keys: InviteRoomKeys, envelope: { ivHex: string; ciphertextHex: string }): Promise<string> {
  const initializationVector = new Uint8Array(hexToBytes(envelope.ivHex))
  const ciphertext = new Uint8Array(hexToBytes(envelope.ciphertextHex))
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: initializationVector },
    keys.requestKey,
    ciphertext,
  )
  return new TextDecoder().decode(plaintext)
}

const openRooms = new Map<string, InviteRoomHandle>()

/**
 * Opens (or reuses) the Trystero room of one invite secret. Requests and
 * welcomes that cannot be decrypted or parsed are ignored: only holders of the
 * invite secret can speak in this room, and everything is validated with zod.
 */
export async function openInviteRoom(options: InviteRoomOptions): Promise<InviteRoomHandle> {
  const existing = openRooms.get(options.secretHex)
  if (existing !== undefined) return existing
  const keys = await deriveInviteRoomKeys(options.secretHex)
  const join = options.join ?? joinRoom
  const room = join({
    appId: options.appId,
    password: keys.roomPassword,
    ...(options.relayUrls ? { relayConfig: { urls: options.relayUrls } } : {}),
  }, keys.roomId)
  const requestAction = room.makeAction<Record<string, string>>('join-req')
  const welcomeAction = room.makeAction<Record<string, string>>('welcome')
  requestAction.onMessage((data, context) => {
    const peerId = context.peerId
    if (options.onRequest === undefined) return
    const envelope = requestEnvelopeSchema.safeParse(data)
    if (!envelope.success) return
    void (async () => {
      const json = await decryptJoinRequestJson(keys, envelope.data)
      const request = joinRequestSchema.parse(JSON.parse(json) as unknown)
      options.onRequest?.(request, peerId)
    })().catch(() => {
      // A foreign secret or malformed request is ignored (SPEC §7.3).
    })
  })
  welcomeAction.onMessage((data, context) => {
    const peerId = context.peerId
    if (options.onWelcome === undefined) return
    const envelope = welcomeEnvelopeSchema.safeParse(data)
    if (!envelope.success) return
    options.onWelcome(envelope.data, peerId)
  })
  const handle: InviteRoomHandle = {
    sendRequest: async (request) => {
      const validated = joinRequestSchema.parse(request)
      const envelope = await encryptJoinRequestJson(keys, JSON.stringify(validated))
      await requestAction.send(envelope)
    },
    sendWelcome: async (targetPeerId, envelope) => {
      const validated = welcomeEnvelopeSchema.parse(envelope)
      await welcomeAction.send(validated, { target: targetPeerId })
    },
    close: async () => {
      openRooms.delete(options.secretHex)
      await room.leave()
    },
  }
  openRooms.set(options.secretHex, handle)
  return handle
}

/** Closes the room of one invite secret when it is gone or expired. */
export async function closeInviteRoom(secretHex: string): Promise<void> {
  const handle = openRooms.get(secretHex)
  if (handle === undefined) return
  await handle.close()
}

/** Test helper: forgets all open rooms without leaving them. */
export function resetOpenInviteRooms(): void {
  openRooms.clear()
}
