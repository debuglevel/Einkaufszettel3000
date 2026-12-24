import type { Quantity, Unit } from './types'

/**
 * Unit families (SPEC §8.5): only grams/kilograms and millilitres/litres are
 * convertible. Every count-like unit is its own family; incompatible units are
 * never offered to the user.
 */
export type UnitFamily = 'mass' | 'volume' | 'count'

const MASS_UNITS: readonly Unit[] = ['g', 'kg']
const VOLUME_UNITS: readonly Unit[] = ['ml', 'l']

export function unitFamily(unit: Unit): UnitFamily {
  if (MASS_UNITS.includes(unit)) {
    return 'mass'
  }
  if (VOLUME_UNITS.includes(unit)) {
    return 'volume'
  }
  return 'count'
}

export function areCompatibleUnits(a: Unit, b: Unit): boolean {
  if (a === b) {
    return true
  }
  const familyA = unitFamily(a)
  const familyB = unitFamily(b)
  if (familyA === 'count' || familyB === 'count') {
    return false
  }
  return familyA === familyB
}

const FAMILY_TO_BASE_FACTOR: Record<string, number> = {
  g: 1,
  kg: 1000,
  ml: 1,
  l: 1000,
}

/** Rounds away floating point noise introduced by conversions and subtraction. */
function roundAmount(amount: number): number {
  return Math.round(amount * 1_000_000) / 1_000_000
}

/**
 * Convert an amount between units. Returns null when the units belong to
 * incompatible families.
 */
export function convertUnitAmount(amount: number, from: Unit, to: Unit): number | null {
  if (from === to) {
    return roundAmount(amount)
  }
  if (!areCompatibleUnits(from, to)) {
    return null
  }
  const factor = FAMILY_TO_BASE_FACTOR[from] / FAMILY_TO_BASE_FACTOR[to]
  return roundAmount(amount * factor)
}

/**
 * Amount still to buy: `max(0, qty − atHome)` in the unit of `qty` (SPEC §8.5).
 * A null `atHome` (never entered) or an incompatible unit means the full
 * quantity has to be bought.
 */
export function toBuyQuantity(qty: Quantity, atHome: Quantity | null): Quantity {
  if (atHome === null) {
    return { amount: roundAmount(qty.amount), unit: qty.unit }
  }
  const atHomeInQtyUnit = convertUnitAmount(atHome.amount, atHome.unit, qty.unit)
  if (atHomeInQtyUnit === null) {
    return { amount: roundAmount(qty.amount), unit: qty.unit }
  }
  const remaining = qty.amount - atHomeInQtyUnit
  const toBuy = Math.max(0, remaining)
  return { amount: roundAmount(toBuy), unit: qty.unit }
}
