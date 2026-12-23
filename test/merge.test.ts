import { describe, expect, it } from 'vitest'
import { createClock, isItem, mergeItem, type Item } from '../src/merge'

const clock = createClock('test', () => 1000)
const f = <T>(v: T) => ({ v, ts: clock.next() })
const base: Item = { id: '1', name: f('Milch'), qty: f('1'), done: f(false), deleted: f(false) }

describe('Zusammenführen', () => {
  it('behält Änderungen an verschiedenen Feldern, in beliebiger Reihenfolge', () => {
    const pc = { ...base, qty: f('2') }
    const handy = { ...base, done: f(true) }
    for (const m of [mergeItem(pc, handy), mergeItem(handy, pc)]) {
      expect(m.qty.v).toBe('2')
      expect(m.done.v).toBe(true)
    }
  })
  it('lässt gelöschte Einträge nicht wieder auftauchen', () => {
    expect(mergeItem({ ...base, deleted: f(true) }, base).deleted.v).toBe(true)
  })
  it('gleicht eine nachgehende Geräteuhr aus', () => {
    const fast = createClock('a', () => 5000).next()
    const slow = createClock('b', () => 10)
    slow.observe(fast)
    expect(slow.next() > fast).toBe(true)
  })
  it('lehnt kaputte Daten ab', () => {
    expect(isItem(base)).toBe(true)
    expect(isItem({ ...base, done: { v: 'ja', ts: 'x' } })).toBe(false)
  })
})
