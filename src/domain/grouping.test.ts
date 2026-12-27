import { describe, expect, it } from 'vitest'
import { groupItems } from './grouping'
import type { ItemState } from './fold'
import type { HlcString } from './types'

function makeItem(itemId: string, listId: string, categoryId: string, name: string): ItemState {
  return {
    itemId,
    listId,
    name,
    qty: { amount: 1, unit: 'Stk' },
    atHome: null,
    note: null,
    categoryId,
    productRef: null,
    source: null,
    symbol: null,
    done: false,
    doneHlc: null,
    doneStoreId: null,
    doneGeo: null,
    deleted: false,
    createdHlc: '0000000000000-000001-x' as HlcString,
    createdDevicePub: 'x',
    lastHlc: '0000000000000-000001-x' as HlcString,
  }
}

const LIST_NAMES: Record<string, string> = { 'list-1': 'Wocheneinkauf', 'list-2': 'Apotheke' }
const listName = (listId: string): string => LIST_NAMES[listId] ?? listId

describe('groupItems', () => {
  it('groups hierarchically by list (alphabetical) and then category (aisle order)', () => {
    const items = [
      makeItem('i1', 'list-1', 'obst-gemuese', 'Apfel'),
      makeItem('i2', 'list-1', 'tiefkuehl', 'Pizza'),
      makeItem('i3', 'list-2', 'drogerie', 'Zahnpasta'),
      makeItem('i4', 'list-1', 'obst-gemuese', 'Banane'),
    ]
    const groups = groupItems(items, ['list', 'category'], listName)
    expect(groups.map((group) => group.label)).toEqual(['Apotheke', 'Wocheneinkauf'])
    expect(groups[0]?.items).toHaveLength(0)
    expect(groups[0]?.subgroups.map((group) => group.label)).toEqual(['Drogerie'])
    expect(groups[1]?.subgroups.map((group) => group.label)).toEqual(['Obst & Gemüse', 'Tiefkühl'])
    expect(groups[1]?.subgroups[0]?.items.map((item) => item.name)).toEqual(['Apfel', 'Banane'])
  })

  it('with a single kind, items sit directly in the groups', () => {
    const items = [makeItem('i1', 'list-2', 'drogerie', 'Zahnpasta')]
    const groups = groupItems(items, ['list'], listName)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.label).toBe('Apotheke')
    expect(groups[0]?.subgroups).toHaveLength(0)
    expect(groups[0]?.items.map((item) => item.itemId)).toEqual(['i1'])
  })

  it('returns an empty list without kinds or without items', () => {
    const items = [makeItem('i1', 'list-1', 'drogerie', 'Zahnpasta')]
    expect(groupItems(items, [], listName)).toEqual([])
    expect(groupItems([], ['list', 'category'], listName)).toEqual([])
  })

  it('falls back to the raw category id with a box emoji for unknown categories', () => {
    const items = [makeItem('i1', 'list-1', 'unbekannt', 'Was anderes')]
    const groups = groupItems(items, ['category'], listName)
    expect(groups).toHaveLength(1)
    expect(groups[0]?.label).toBe('unbekannt')
    expect(groups[0]?.emoji).toBe('\u{1F4E6}')
  })
})
