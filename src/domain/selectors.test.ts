import { describe, it, expect } from 'vitest'
import { foldOps } from './fold'
import { selectList, selectOpenItems, selectRecentlyCheckedItems } from './selectors'
import {
  createTestDevice,
  makeItemCheckOp,
  makeItemCreateOp,
  makeItemDeleteOp,
  makeListCreateOp,
  makeListDeleteOp,
  TEST_GROUP_ID,
  TEST_NOW_MS,
} from './testing'

describe('selectList', () => {
  it('returns the list when it exists and is not deleted', () => {
    const device = createTestDevice()
    const ops = [makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf')]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectList(state, 'list-1')?.name).toBe('Einkauf')
  })

  it('returns null for a deleted or unknown list', () => {
    const device = createTestDevice()
    const ops = [makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'), makeListDeleteOp(device, 2, 1, 'list-1')]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectList(state, 'list-1')).toBeNull()
    expect(selectList(state, 'unknown')).toBeNull()
  })
})

describe('selectOpenItems', () => {
  it('returns open items in creation order', () => {
    const device = createTestDevice()
    const ops = [
      makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'),
      makeItemCreateOp(device, 2, 1, 'item-1', 'list-1', 'Milch'),
      makeItemCreateOp(device, 3, 2, 'item-2', 'list-1', 'Brot'),
    ]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectOpenItems(state, 'list-1').map((item) => item.name)).toEqual(['Milch', 'Brot'])
  })

  it('excludes done and deleted items and other lists', () => {
    const device = createTestDevice()
    const ops = [
      makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'),
      makeItemCreateOp(device, 2, 1, 'item-1', 'list-1', 'Milch'),
      makeItemCreateOp(device, 3, 2, 'item-2', 'list-1', 'Brot'),
      makeItemCreateOp(device, 4, 3, 'item-3', 'list-1', 'Käse'),
      makeItemCheckOp(device, 5, 4, 'item-1'),
      makeItemDeleteOp(device, 6, 5, 'item-2'),
    ]
    const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state
    expect(selectOpenItems(state, 'list-1').map((item) => item.name)).toEqual(['Käse'])
    expect(selectRecentlyCheckedItems(state, 'list-1').map((item) => item.name)).toEqual(['Milch'])
  })
})

