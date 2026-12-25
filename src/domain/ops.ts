import { finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { isFutureHlc, parseHlc } from './hlc'
import { opBodySchema } from './opSchemas'
import { OP_KIND } from './types'
import type { OpBody, SignedOp } from './types'

/** Why an operation was rejected (SPEC §4.1). */
export type OpRejectionReason =
  | 'wrong-kind'
  | 'bad-signature'
  | 'invalid-json'
  | 'invalid-body'
  | 'wrong-group'
  | 'hlc-device-mismatch'
  | 'too-far-in-future'
  | 'forbidden'

export type OpValidationResult =
  | { ok: true; op: SignedOp; body: OpBody }
  | { ok: false; reason: OpRejectionReason }

/**
 * Wrap an operation body in a signed Nostr event (kind 9900). The event is
 * only a signed container; it is never published in clear text.
 */
export function createSignedOp(body: OpBody, deviceSecretKey: Uint8Array, createdAtSeconds: number): SignedOp {
  return finalizeEvent(
    {
      kind: OP_KIND,
      tags: [],
      content: JSON.stringify(body),
      created_at: createdAtSeconds,
    },
    deviceSecretKey,
  )
}

/**
 * Validate a received operation against every rule of SPEC §4.1: correct kind,
 * valid signature and event id, valid body/payload, matching group, and the
 * HLC must name the signing device.
 *
 * `verifyEvent` caches its result on the event object, so validation always
 * runs on a fresh plain copy and can never trust a cached verification mark.
 */
export function validateOp(event: Event, expectedGroupId: string, nowMs: number): OpValidationResult {
  if (event.kind !== OP_KIND) {
    return { ok: false, reason: 'wrong-kind' }
  }
  const freshEvent: Event = {
    kind: event.kind,
    tags: event.tags,
    content: event.content,
    created_at: event.created_at,
    pubkey: event.pubkey,
    id: event.id,
    sig: event.sig,
  }
  if (!verifyEvent(freshEvent)) {
    return { ok: false, reason: 'bad-signature' }
  }
  let json: unknown
  try {
    json = JSON.parse(event.content)
  } catch {
    return { ok: false, reason: 'invalid-json' }
  }
  // The zod schema discriminates by `type`, so the payload of the operation is
  // checked against its own per-type schema. A parse failure means a malformed
  // body or payload.
  let body: OpBody
  try {
    body = opBodySchema.parse(json)
  } catch {
    return { ok: false, reason: 'invalid-body' }
  }
  if (body.groupId !== expectedGroupId) {
    return { ok: false, reason: 'wrong-group' }
  }
  const parsedHlc = parseHlc(body.hlc)
  if (parsedHlc === null || parsedHlc.devicePub !== event.pubkey) {
    return { ok: false, reason: 'hlc-device-mismatch' }
  }
  if (isFutureHlc(body.hlc, nowMs)) {
    return { ok: false, reason: 'too-far-in-future' }
  }
  return { ok: true, op: event, body }
}
