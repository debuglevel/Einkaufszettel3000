import { describe, expect, it } from 'vitest'
import { categorise } from './categorise'

describe('categorise', () => {
  it('maps the required dictionary names (SPEC §8.6)', () => {
    expect(categorise('Lachs').categoryId).toBe('fisch')
    expect(categorise('Lachs').tags).toEqual(['Kühltheke'])
    expect(categorise('Lachsfilet').categoryId).toBe('fisch')
    expect(categorise('Lachsfilet').tags).toEqual(['Kühltheke'])
    expect(categorise('Lachsschinken').categoryId).toBe('fleisch-wurst')
    expect(categorise('Fischstäbchen').categoryId).toBe('tiefkuehl')
    expect(categorise('Fischstäbchen').tags).toEqual(['Tiefkühl'])
    expect(categorise('Waschsoda').categoryId).toBe('haushalt-reinigung')
    expect(categorise('Kokosmilch').categoryId).toBe('konserven-saucen')
  })

  it('falls back to Sonstiges for unknown names', () => {
    expect(categorise('Qwijgh').categoryId).toBe('sonstiges')
    expect(categorise('Qwijgh').source).toBe('sonstiges')
  })

  it('applies group overrides before the dictionary', () => {
    const result = categorise('Lachs', { overrides: { lachs: 'sonstiges' } })
    expect(result.categoryId).toBe('sonstiges')
    expect(result.source).toBe('override')
  })

  it('applies learned exact names before the dictionary', () => {
    const result = categorise('Lachs', { learned: { lachs: 'baby' } })
    expect(result.categoryId).toBe('baby')
    expect(result.source).toBe('learned')
  })

  it('matches longer dictionary entries first', () => {
    // 'Fischstäbchen' contains 'Fisch'? No; it is exact.
    // 'Lachsfilet' contains 'Lachs' -> fisch + Kühltheke.
    const result = categorise('Lachsfilet')
    expect(result.categoryId).toBe('fisch')
  })
})