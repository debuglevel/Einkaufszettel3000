import { describe, expect, it } from 'vitest'
import { CATALOGUE } from './catalogue'
import { CATEGORIES } from './categories'
import { UNITS } from './types'

describe('catalogue', () => {
  it('contains at least 300 entries (SPEC §8.3)', () => {
    expect(CATALOGUE.length).toBeGreaterThanOrEqual(300)
  })

  it('has unique name keys within a category', () => {
    const seen = new Set<string>()
    for (const entry of CATALOGUE) {
      const key = `${entry.nameKey}|${entry.categoryId}`
      expect(seen.has(key)).toBe(false)
      seen.add(key)
    }
  })

  it('uses only known category ids', () => {
    const ids = new Set(CATEGORIES.map((category) => category.id))
    for (const entry of CATALOGUE) {
      expect(ids.has(entry.categoryId)).toBe(true)
    }
  })

  it('uses only valid units and matches the nameKey rule', () => {
    for (const entry of CATALOGUE) {
      expect(UNITS).toContain(entry.unit)
      expect(entry.nameKey).toBe(entry.name.toLowerCase().trim())
      expect(entry.emoji).not.toBe('')
    }
  })
})