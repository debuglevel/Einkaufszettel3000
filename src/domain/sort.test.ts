import { describe, it, expect } from 'vitest'
import { sortItems } from './sort'

const base = { done: false, createdHlc: '000000000000001-000001-aa', }

describe('sortItems', () => {
  const items = [
    { ...base, itemId: 'item-2', name: 'Brot', categoryId: 'backwaren', lastHlc: '000000000000003-000001-aa' },
    { ...base, itemId: 'item-1', name: 'Milch', categoryId: 'milch-kaez', lastHlc: '000000000000002-000001-aa' },
    { ...base, itemId: 'item-3', name: 'Apfel', categoryId: 'obst-gemuese', lastHlc: '000000000000001-000001-aa' },
  ]

  it('sorts by category then name (A–Z within a category)', () => {
    const result = sortItems(items, 'category')
    expect(result.map((i) => i.name)).toEqual(['Brot', 'Milch', 'Apfel'])
  })

  it('sorts A–Z by name', () => {
    const result = sortItems(items, 'A-Z')
    expect(result.map((i) => i.name)).toEqual(['Apfel', 'Brot', 'Milch'])
  })

  it('sorts recently added first', () => {
    const result = sortItems(items, 'recently-added')
    expect(result.map((i) => i.name)).toEqual(['Brot', 'Milch', 'Apfel'])
  })

  it('keeps the original order in manual mode', () => {
    const result = sortItems(items, 'manual')
    expect(result.map((i) => i.name)).toEqual(['Brot', 'Milch', 'Apfel'])
  })
})