import { describe, expect, it } from 'vitest'
import type { SignedOp } from './types'
import { itemHistory } from './itemHistory'

function makeOp(type: string, payload: unknown, hlc: string): SignedOp {
  // The op content is the flat signed op body (as written by the store).
  return {
    kind: 9900,
    tags: [],
    content: JSON.stringify({ groupId: 'group-1', seq: 1, hlc, type, payload }),
    created_at: 1_700_000_000,
    pubkey: 'device-1',
    id: `id-${type}-${hlc}`,
  } as unknown as SignedOp
}

describe('itemHistory', () => {
  it('returns the create and check entries for an item, sorted by HLC', () => {
    const create = makeOp('item.create', { itemId: 'item-1', qty: { amount: 2, unit: 'Stk' }, note: 'Milch' }, 'hlc-1')
    const check = makeOp('item.check', { itemId: 'item-1' }, 'hlc-2')
    const other = makeOp('item.create', { itemId: 'item-2', qty: { amount: 1, unit: 'Stk' } }, 'hlc-3')

    const entries = itemHistory([check, create, other], 'item-1')

    expect(entries).toHaveLength(2)
    expect(entries[0]?.action).toBe('create')
    expect(entries[0]?.qty).toEqual({ amount: 2, unit: 'Stk' })
    expect(entries[1]?.action).toBe('check')
  })

  it('returns update entries with the changed fields and the new quantity', () => {
    const create = makeOp('item.create', { itemId: 'item-1', qty: { amount: 1, unit: 'Stk' } }, 'hlc-1')
    const update = makeOp('item.update', { itemId: 'item-1', fields: { qty: { amount: 3, unit: 'Stk' }, note: 'laktosefrei' } }, 'hlc-2')
    const entries = itemHistory([update, create], 'item-1')
    expect(entries).toHaveLength(2)
    expect(entries[1]?.action).toBe('update')
    expect(entries[1]?.qty).toEqual({ amount: 3, unit: 'Stk' })
    expect(entries[1]?.note).toBe('laktosefrei')
    expect(entries[1]?.changedFields).toEqual(['qty', 'note'])
    expect(entries[1]?.eventId).toContain('item.update')
  })

  it('returns an empty list for an unknown item', () => {
    const create = makeOp('item.create', { itemId: 'item-1', qty: { amount: 1, unit: 'Stk' } }, 'hlc-1')
    expect(itemHistory([create], 'item-x')).toEqual([])
  })
})