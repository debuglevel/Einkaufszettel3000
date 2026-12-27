import { describe, expect, it } from 'vitest'
import { parseItemInput } from './parseInput'

describe('parseItemInput', () => {
  it('parses "300g Mehl"', () => {
    expect(parseItemInput('300g Mehl')).toEqual({ name: 'Mehl', qty: { amount: 300, unit: 'g' } })
  })

  it('parses "2 x Milch"', () => {
    expect(parseItemInput('2 x Milch')).toEqual({ name: 'Milch', qty: { amount: 2, unit: 'Stück' } })
  })

  it('parses "1 Stk Milch"', () => {
    expect(parseItemInput('1 Stk Milch')).toEqual({ name: 'Milch', qty: { amount: 1, unit: 'Stück' } })
  })

  it('parses a bare name', () => {
    expect(parseItemInput('Mehl')).toEqual({ name: 'Mehl', qty: null })
  })

  it('treats "500" as a plain name', () => {
    expect(parseItemInput('500')).toEqual({ name: '500', qty: null })
  })

  it('returns empty for empty input', () => {
    expect(parseItemInput('')).toEqual({ name: '', qty: null })
  })
})