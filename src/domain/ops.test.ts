import { describe, it, expect } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { formatHlc, MAX_CLOCK_SKEW_MS } from './hlc'
import { createSignedOp, validateOp } from './ops'
import { OP_KIND } from './types'
import type { OpBody } from './types'
import { createTestDevice, signTestOp, TEST_GROUP_ID, TEST_NOW_MS, TEST_WALL_MS } from './testing'

const CREATED_AT_SECONDS = Math.floor(TEST_NOW_MS / 1000)

function makeItemCreateBody(devicePub: string, groupId: string = TEST_GROUP_ID): OpBody {
  return {
    groupId,
    seq: 1,
    hlc: formatHlc(TEST_WALL_MS, 0, devicePub),
    type: 'item.create',
    payload: {
      itemId: 'item-1',
      listId: 'list-1',
      name: 'Milch',
      qty: { amount: 2, unit: 'Stück' },
      categoryId: 'category-1',
    },
  }
}

describe('validateOp', () => {
  it('accepts a correctly signed operation and returns its body', () => {
    const device = createTestDevice()
    const op = createSignedOp(makeItemCreateBody(device.devicePub), device.secretKey, CREATED_AT_SECONDS)
    const result = validateOp(op, TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.body.type).toBe('item.create')
      expect(result.body.groupId).toBe(TEST_GROUP_ID)
      expect(result.op.id).toBe(op.id)
      expect(result.op.pubkey).toBe(device.devicePub)
    }
  })

  it('rejects events of the wrong kind', () => {
    const device = createTestDevice()
    const wrongKind = finalizeEvent(
      { kind: 1, tags: [], content: JSON.stringify(makeItemCreateBody(device.devicePub)), created_at: CREATED_AT_SECONDS },
      device.secretKey,
    )
    const result = validateOp(wrongKind, TEST_GROUP_ID, TEST_NOW_MS)
    expect(result).toEqual({ ok: false, reason: 'wrong-kind' })
  })

  it('rejects a tampered payload (content no longer matches the signature)', () => {
    const device = createTestDevice()
    const op = createSignedOp(makeItemCreateBody(device.devicePub), device.secretKey, CREATED_AT_SECONDS)
    const tampered: Event = { ...op, content: JSON.stringify({ ...makeItemCreateBody(device.devicePub), type: 'chat.message' }) }
    expect(validateOp(tampered, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'bad-signature' })
  })

  it('rejects a forged signature', () => {
    const device = createTestDevice()
    const otherDeviceSecretKey = generateSecretKey()
    const op = createSignedOp(makeItemCreateBody(device.devicePub), device.secretKey, CREATED_AT_SECONDS)
    const signedByOther = finalizeEvent(
      { kind: OP_KIND, tags: [], content: op.content, created_at: CREATED_AT_SECONDS },
      otherDeviceSecretKey,
    )
    const forged: Event = { ...op, sig: signedByOther.sig }
    expect(validateOp(forged, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'bad-signature' })
  })

  it('rejects a self-consistent event signed by a foreign device key', () => {
    const device = createTestDevice()
    const body = makeItemCreateBody(device.devicePub)
    const foreignSecretKey = generateSecretKey()
    const foreignOp = finalizeEvent(
      { kind: OP_KIND, tags: [], content: JSON.stringify(body), created_at: CREATED_AT_SECONDS },
      foreignSecretKey,
    )
    const result = validateOp(foreignOp, TEST_GROUP_ID, TEST_NOW_MS)
    expect(result.ok).toBe(false)
  })
})

describe('validateOp rejections', () => {
  it('rejects content that is not JSON', () => {
    const device = createTestDevice()
    const notJson = finalizeEvent(
      { kind: OP_KIND, tags: [], content: 'not json', created_at: CREATED_AT_SECONDS },
      device.secretKey,
    )
    expect(validateOp(notJson, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'invalid-json' })
  })

  it('rejects an invalid payload for the operation type', () => {
    const device = createTestDevice()
    const invalidBody = {
      groupId: TEST_GROUP_ID,
      seq: 1,
      hlc: formatHlc(TEST_WALL_MS, 0, device.devicePub),
      type: 'item.create',
      // Missing name, qty and categoryId.
      payload: { itemId: 'item-1', listId: 'list-1' },
    }
    const invalidOp = finalizeEvent(
      { kind: OP_KIND, tags: [], content: JSON.stringify(invalidBody), created_at: CREATED_AT_SECONDS },
      device.secretKey,
    )
    expect(validateOp(invalidOp, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'invalid-body' })
  })

  it('rejects operations for a different group', () => {
    const device = createTestDevice()
    const op = createSignedOp(makeItemCreateBody(device.devicePub, 'other-group'), device.secretKey, CREATED_AT_SECONDS)
    expect(validateOp(op, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'wrong-group' })
  })

  it('rejects an HLC that names a different device than the signer', () => {
    const device = createTestDevice()
    const otherDevicePub = getPublicKey(generateSecretKey())
    const body: OpBody = {
      groupId: TEST_GROUP_ID,
      seq: 1,
      hlc: formatHlc(TEST_WALL_MS, 0, otherDevicePub),
      type: 'item.create',
      payload: { itemId: 'item-1', listId: 'list-1', name: 'Milch', qty: { amount: 2, unit: 'Stück' }, categoryId: 'category-1' },
    }
    const op = createSignedOp(body, device.secretKey, CREATED_AT_SECONDS)
    expect(validateOp(op, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'hlc-device-mismatch' })
  })

  it('quarantine-rejects operations more than 24 hours in the future', () => {
    const device = createTestDevice()
    const body = makeItemCreateBody(device.devicePub)
    const futureBody: OpBody = { ...body, hlc: formatHlc(TEST_NOW_MS + MAX_CLOCK_SKEW_MS + 1_000, 0, device.devicePub) }
    const op = createSignedOp(futureBody, device.secretKey, CREATED_AT_SECONDS)
    expect(validateOp(op, TEST_GROUP_ID, TEST_NOW_MS)).toEqual({ ok: false, reason: 'too-far-in-future' })
  })
})

describe('createSignedOp', () => {
  it('produces a verifiable event of kind 9900', () => {
    const device = createTestDevice()
    const op = signTestOp(makeItemCreateBody(device.devicePub), device)
    expect(op.kind).toBe(OP_KIND)
    expect(op.pubkey).toBe(device.devicePub)
    expect(validateOp(op, TEST_GROUP_ID, TEST_NOW_MS).ok).toBe(true)
  })
})
