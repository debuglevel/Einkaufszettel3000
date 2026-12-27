import { describe, expect, it } from 'vitest'
import type { SignedOp } from './types'
import { itemHistory } from './itemHistory'

function makeOp(type: string, payload: unknown, hlc: string): SignedOp {
  return {
    kind: 9900,
    tags: [],
    content: JSON.stringify({ type, payload, body: { hlc } }),
    created_at: 1_700_000_000,
    pubkey: 'device-1',
    id: `id-${type}`,
  } as unknown as SignedOp
}

describe('itemHistory', () => {
  it('returns the create and check entries for an item, sorted by HLC', () => {
    const create = makeOp('item.create', { itemId: 'item-1', qty: { amount: 2, unit: 'Stück' }, note: 'Milch' }, 'hlc-1')
    const check = makeOp('item.check', { itemId: 'item-1' }, 'hlc-2')
    const other = makeOp('item.create', { itemId: 'item-2', qty: { amount: 1, unit: 'Stück' } }, 'hlc-3')

    const entries = itemHistory([check, create, other], 'item-1')

    expect(entries).toHaveLength(2)
    expect(entries[0]?.action).toBe('create')
    expect(entries[0]?.qty).toEqual({ amount: 2, unit: 'Stück' })
    expect(entries[1]?.action).toBe('check')
  })

  it('returns an empty list for an unknown item', () => {
    const create = makeOp('item.create', { itemId: 'item-1', qty: { amount: 1, unit: 'Stück' } }, 'hlc-1')
    expect(itemHistory([create], 'item-x')).toEqual([])
  })
})