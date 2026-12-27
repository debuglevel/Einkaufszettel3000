import { describe, expect, it } from 'vitest'
import { matchTier, purchaseDecay, suggest } from './suggest'
import type { ItemWithPurchase } from './suggest'
import { CATALOGUE } from './catalogue'

const NOW = 1_700_000_000_000

function item(name: string, purchaseInfo?: ItemWithPurchase['purchaseInfo']): ItemWithPurchase {
  return {
    name,
    nameKey: name.toLowerCase(),
    categoryId: 'sonstiges',
    emoji: '📦',
    unit: 'Stück',
    ...(purchaseInfo ? { purchaseInfo } : {}),
  }
}

describe('matchTier', () => {
  it('ranks prefix above word start above substring above fuzzy', () => {
    expect(matchTier('Milch', 'Milch')).toBe('prefix')
    expect(matchTier('Milch', 'Brot Milch')).toBe('word-start')
    expect(matchTier('ilch', 'Brot Milch')).toBe('substring')
    expect(matchTier('Milx', 'Brot Milch')).toBe('fuzzy')
  })

  it('is case-insensitive', () => {
    expect(matchTier('milch', 'Milch')).toBe('prefix')
  })
})

describe('purchaseDecay', () => {
  it('is 0 without a timestamp and decays with age', () => {
    expect(purchaseDecay(undefined, NOW)).toBe(0)
    const fresh = purchaseDecay(NOW - 1000, NOW)
    const old = purchaseDecay(NOW - 100 * 24 * 60 * 60 * 1000, NOW)
    expect(fresh).toBeGreaterThan(old)
    expect(old).toBe(0)
  })
})

describe('suggest', () => {
  it('ranks a prefix match before a substring match', () => {
    const result = suggest('Milch', [item('Milch'), item('Brot Milch')])
    expect(result[0].item.name).toBe('Milch')
  })

  it('breaks ties within a tier by purchase count with recency decay', () => {
    const recent = item('Milch', { purchaseCount: 3, lastPurchaseAt: NOW - 1000 })
    const stale = item('Milch Extra', { purchaseCount: 3, lastPurchaseAt: NOW - 100 * 24 * 60 * 60 * 1000 })
    const result = suggest('Milch', [stale, recent], NOW)
    expect(result[0].item.name).toBe('Milch')
    expect(result[0].score).toBeGreaterThan(result[1].score)
  })

  it('falls back to the catalogue when no local items exist', () => {
    const result = suggest('Milch', [], NOW)
    expect(result.length).toBe(CATALOGUE.length)
  })
})