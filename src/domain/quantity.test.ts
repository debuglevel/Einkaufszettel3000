import { describe, it, expect } from 'vitest'
import { areCompatibleUnits, convertUnitAmount, toBuyQuantity, unitFamily } from './quantity'
import type { Quantity } from './types'

describe('unitFamily', () => {
  it('groups grams and kilograms as mass', () => {
    expect(unitFamily('g')).toBe('mass')
    expect(unitFamily('kg')).toBe('mass')
  })

  it('groups millilitres and litres as volume', () => {
    expect(unitFamily('ml')).toBe('volume')
    expect(unitFamily('l')).toBe('volume')
  })

  it('treats every count-like unit as its own family', () => {
    for (const unit of ['Stück', 'Packungen', 'Dose', 'Flasche', 'Bund'] as const) {
      expect(unitFamily(unit)).toBe('count')
    }
  })
})

describe('areCompatibleUnits', () => {
  it('accepts the same unit and convertible families', () => {
    expect(areCompatibleUnits('g', 'g')).toBe(true)
    expect(areCompatibleUnits('g', 'kg')).toBe(true)
    expect(areCompatibleUnits('ml', 'l')).toBe(true)
  })

  it('rejects mass against volume', () => {
    expect(areCompatibleUnits('g', 'ml')).toBe(false)
  })

  it('rejects different count-like units', () => {
    expect(areCompatibleUnits('Stück', 'Packungen')).toBe(false)
    expect(areCompatibleUnits('Stück', 'Dose')).toBe(false)
    expect(areCompatibleUnits('Stück', 'g')).toBe(false)
  })
})

describe('convertUnitAmount', () => {
  it('converts between grams and kilograms', () => {
    expect(convertUnitAmount(0.5, 'kg', 'g')).toBe(500)
    expect(convertUnitAmount(200, 'g', 'kg')).toBe(0.2)
    expect(convertUnitAmount(1.5, 'kg', 'kg')).toBe(1.5)
  })

  it('converts between millilitres and litres', () => {
    expect(convertUnitAmount(1, 'l', 'ml')).toBe(1000)
    expect(convertUnitAmount(250, 'ml', 'l')).toBe(0.25)
  })

  it('returns null for incompatible units', () => {
    expect(convertUnitAmount(3, 'Stück', 'g')).toBeNull()
    expect(convertUnitAmount(2, 'Dose', 'Stück')).toBeNull()
    expect(convertUnitAmount(100, 'ml', 'g')).toBeNull()
  })

  it('rounds away floating point noise', () => {
    expect(convertUnitAmount(0.1 + 0.2, 'kg', 'g')).toBe(300)
  })
})

describe('toBuyQuantity', () => {
  it('subtracts the amount already at home (SPEC §8.5: 500 g − 200 g = 300 g)', () => {
    const toBuy = toBuyQuantity({ amount: 500, unit: 'g' }, { amount: 200, unit: 'g' })
    expect(toBuy).toEqual({ amount: 300, unit: 'g' })
  })

  it('converts units within the same family before subtracting', () => {
    const toBuy = toBuyQuantity({ amount: 0.5, unit: 'kg' }, { amount: 200, unit: 'g' })
    expect(toBuy).toEqual({ amount: 0.3, unit: 'kg' })
  })

  it('clamps to zero when more is at home than needed', () => {
    const toBuy = toBuyQuantity({ amount: 300, unit: 'g' }, { amount: 500, unit: 'g' })
    expect(toBuy).toEqual({ amount: 0, unit: 'g' })
  })

  it('returns the full quantity when nothing is at home', () => {
    const toBuy = toBuyQuantity({ amount: 2, unit: 'Stück' }, null)
    expect(toBuy).toEqual({ amount: 2, unit: 'Stück' })
  })

  it('returns the full quantity when the units are incompatible', () => {
    const atHome: Quantity = { amount: 500, unit: 'g' }
    const toBuy = toBuyQuantity({ amount: 2, unit: 'Stück' }, atHome)
    expect(toBuy).toEqual({ amount: 2, unit: 'Stück' })
  })

  it('counts discrete units exactly', () => {
    const toBuy = toBuyQuantity({ amount: 5, unit: 'Stück' }, { amount: 2, unit: 'Stück' })
    expect(toBuy).toEqual({ amount: 3, unit: 'Stück' })
  })
})
