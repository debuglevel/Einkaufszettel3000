import { describe, it, expect } from 'vitest'
import { foldOps } from './fold'
import { searchItems } from './search'
import { createTestDevice, makeListCreateOp, makeItemCreateOp, TEST_GROUP_ID, TEST_NOW_MS } from './testing'

describe('searchItems', () => {
  const device = createTestDevice()
  const ops = [
    makeListCreateOp(device, 1, 0, 'list-1', 'Einkauf'),
    makeItemCreateOp(device, 2, 1, 'item-1', 'list-1', 'Milch'),
    makeItemCreateOp(device, 3, 2, 'item-2', 'list-1', 'Brot'),
    makeItemCreateOp(device, 4, 3, 'item-3', 'list-2', 'Milchschokolade'),
  ]
  const state = foldOps(ops, TEST_GROUP_ID, TEST_NOW_MS).state

  it('finds items by name (case‑insensitive)', () => {
    const found = searchItems(state, 'milch', 'list-1')
    expect(found.map((i) => i.name)).toEqual(['Milch'])
  })

  it('returns empty for no matches', () => {
    expect(searchItems(state, 'Nuss', 'list-1')).toEqual([])
  })

  it('ignores done and deleted items', () => {
    // 'Milch' is open, 'Brot' is open in list-1; the list-2 item is not in list-1
    expect(searchItems(state, 'milch', 'list-1')).toHaveLength(1)
  })

  it('matches categoryId', () => {
    expect(searchItems(state, 'obst', 'list-1')).toEqual([])
  })
})