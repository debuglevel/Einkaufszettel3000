import { describe, expect, it } from 'vitest'
import { sortItems } from './sort'
import type { SortableItem } from './sort'

function item(itemId: string, name: string, categoryId: string, createdHlc: string): SortableItem {
  return { itemId, name, categoryId, done: false, createdHlc }
}

const items = [
  item('1', 'Milch', 'milch-kaez', 'h-003'),
  item('2', 'Apfel', 'obst-gemuese', 'h-001'),
  item('3', 'Brot', 'backwaren', 'h-002'),
]

describe('sortItems', () => {
  it('sorts by category A–Z, name A–Z within a category', () => {
    const sorted = sortItems(items, 'category-asc')
    expect(sorted.map((entry) => entry.name)).toEqual(['Brot', 'Milch', 'Apfel'])
  })

  it('sorts by category Z–A', () => {
    const sorted = sortItems(items, 'category-desc')
    expect(sorted.map((entry) => entry.name)).toEqual(['Apfel', 'Milch', 'Brot'])
  })

  it('sorts by name A–Z and Z–A case-insensitively', () => {
    expect(sortItems(items, 'name-asc').map((entry) => entry.name)).toEqual(['Apfel', 'Brot', 'Milch'])
    expect(sortItems(items, 'name-desc').map((entry) => entry.name)).toEqual(['Milch', 'Brot', 'Apfel'])
  })

  it('sorts by newest and oldest (HLC)', () => {
    expect(sortItems(items, 'newest').map((entry) => entry.itemId)).toEqual(['1', '3', '2'])
    expect(sortItems(items, 'oldest').map((entry) => entry.itemId)).toEqual(['2', '3', '1'])
  })

  it('keeps the given order for manual sorting', () => {
    expect(sortItems(items, 'manual').map((entry) => entry.itemId)).toEqual(['1', '2', '3'])
  })
})

describe('sortItems: list modes', () => {
  const listItems = [
    { itemId: '1', name: 'Zahnpasta', categoryId: 'drogerie', listId: 'list-2', done: false, createdHlc: 'a' },
    { itemId: '2', name: 'Milch', categoryId: 'milch-kaez', listId: 'list-1', done: false, createdHlc: 'b' },
    { itemId: '3', name: 'Brot', categoryId: 'backwaren', listId: 'list-2', done: false, createdHlc: 'c' },
  ]
  const names = (listId: string): string => (listId === 'list-1' ? 'Wocheneinkauf' : 'Apotheke')

  it('sorts by list name A–Z, name within a list', () => {
    expect(sortItems(listItems, 'list-asc', names).map((entry) => entry.name)).toEqual(['Brot', 'Zahnpasta', 'Milch'])
  })

  it('sorts by list name Z–A', () => {
    expect(sortItems(listItems, 'list-desc', names).map((entry) => entry.name)).toEqual(['Milch', 'Brot', 'Zahnpasta'])
  })

  it('falls back to the raw list id without a resolver', () => {
    expect(sortItems(listItems, 'list-asc').map((entry) => entry.itemId)).toEqual(['2', '3', '1'])
  })
})
