import { describe, expect, it } from 'vitest'
import {
  listSelectionToString,
  parseListSelection,
  toggleListId,
  visibleListIds,
  type ListSelection,
} from './listFilter'

const ALL = ['default-list', 'sommerfest', 'cocktail-stand']

describe('visibleListIds', () => {
  it('returns all list ids for "Alle"', () => {
    expect(visibleListIds(ALL, 'all')).toEqual(ALL)
  })

  it('returns no list ids for "Keine"', () => {
    expect(visibleListIds(ALL, 'none')).toEqual([])
  })

  it('returns only the selected list for a single selection', () => {
    const selection: ListSelection = ['sommerfest']
    expect(visibleListIds(ALL, selection)).toEqual(['sommerfest'])
  })
})

describe('toggleListId', () => {
  it('selects a single list from "Keine"', () => {
    expect(toggleListId('none', 'sommerfest', ALL)).toEqual(['sommerfest'])
  })

  it('removes one list from "Alle"', () => {
    expect(toggleListId('all', 'default-list', ALL)).toEqual(['sommerfest', 'cocktail-stand'])
  })

  it('deselects the last list to "Keine"', () => {
    expect(toggleListId(['sommerfest'], 'sommerfest', ALL)).toBe('none')
  })

  it('adds a list to an existing selection', () => {
    expect(toggleListId(['sommerfest'], 'cocktail-stand', ALL)).toEqual(['sommerfest', 'cocktail-stand'])
  })
})

describe('serialisation', () => {
  it('round-trips through localStorage strings', () => {
    expect(parseListSelection(listSelectionToString('all'), ALL)).toBe('all')
    expect(parseListSelection(listSelectionToString('none'), ALL)).toBe('none')
    expect(parseListSelection(listSelectionToString(['sommerfest', 'cocktail-stand']), ALL)).toEqual([
      'sommerfest',
      'cocktail-stand',
    ])
  })

  it('falls back to "Alle" for unknown ids', () => {
    expect(parseListSelection('unknown,also-unknown', ALL)).toBe('all')
  })
})