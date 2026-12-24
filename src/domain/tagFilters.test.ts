import { describe, it, expect } from 'vitest'
import { hasCrossTag, findCrossTag, tagFilter, CROSS_TAGS } from './tagFilters'

describe('cross tags', () => {
  it('Kühltheke applies to Fisch, Tiefkühl to Tiefkühl (SPEC §8.6)', () => {
    expect(hasCrossTag('fisch', 'Kühltheke')).toBe(true)
    expect(hasCrossTag('tiefkuehl', 'Tiefkühl')).toBe(true)
    expect(hasCrossTag('fisch', 'Tiefkühl')).toBe(false)
    expect(hasCrossTag('backwaren', 'Kühltheke')).toBe(false)
  })

  it('finds the matching tag for an item', () => {
    expect(findCrossTag('fisch', CROSS_TAGS)).toBe('Kühltheke')
    expect(findCrossTag('tiefkuehl', CROSS_TAGS)).toBe('Tiefkühl')
    expect(findCrossTag('baby', CROSS_TAGS)).toBeNull()
  })

  it('filters items by tag chips', () => {
    expect(tagFilter('fisch')).toBe(true)
    expect(tagFilter('tiefkuehl')).toBe(true)
    expect(tagFilter('drogerie')).toBe(false)
  })
})