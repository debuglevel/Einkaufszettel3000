import { describe, it, expect } from 'vitest'
import { buildDetailView } from './detailView'
import { foldOps } from './fold'
import { createTestDevice, makeItemCreateOp, TEST_GROUP_ID, TEST_NOW_MS } from './testing'

describe('buildDetailView', () => {
  it('computes toBuy = max(0, qty − atHome)', () => {
    const device = createTestDevice()
    const ops = [
      makeItemCreateOp(device, 1, 0, 'item-1', 'list-1', 'Mehl'),
    ]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    const item = state.items['item-1']
    if (item === undefined) throw new Error('missing item')
    const view = buildDetailView(item, [
      { devicePub: 'x', time: '10:00', action: 'create', qty: { amount: 1000, unit: 'g' }, note: null, changedFields: [], eventId: 'e1', memberName: null, deviceName: null },
    ])
    expect(view.toBuy).toEqual({ amount: 1, unit: 'Stk' })
  })

  it('shows genug zuhause when atHome covers qty', () => {
    const device = createTestDevice()
    const ops = [makeItemCreateOp(device, 1, 0, 'item-1', 'list-1', 'Mehl')]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    const item = state.items['item-1']
    if (item === undefined) throw new Error('missing item')
    const withAtHome = { ...item, atHome: { amount: 1, unit: 'Stk' as const } }
    const view = buildDetailView(withAtHome, [])
    expect(view.toBuy.amount).toBe(0)
    expect(view.toBuy.unit).toBe('Stk')
  })
})