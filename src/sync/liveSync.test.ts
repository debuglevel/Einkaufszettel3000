import { describe, expect, it } from 'vitest'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { createSignedOp } from '../domain/ops'
import { formatHlc } from '../domain/hlc'
import type { SignedOp } from '../domain/types'
import { missingOps, versionVectorFromOps } from './versionVector'

const secret = generateSecretKey()
const pub = getPublicKey(secret)
const op = (seq: number): SignedOp => createSignedOp(
  { groupId: 'default-group', seq, hlc: formatHlc(seq, 0, pub), type: 'item.check', payload: { itemId: 'x' } },
  secret, 1,
)

describe('version vector', () => {
  it('stops at the first gap so that lost ops are requested again', () => {
    const vector = versionVectorFromOps([op(1), op(2), op(4)])
    expect(vector[pub]).toBe(2)
    expect(missingOps([op(1), op(2), op(3), op(4)], vector)).toHaveLength(2)
  })
})
