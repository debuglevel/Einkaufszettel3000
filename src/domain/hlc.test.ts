import { describe, it, expect } from 'vitest'
import {
  compareHlc,
  createHybridClock,
  formatHlc,
  isFutureHlc,
  MAX_CLOCK_SKEW_MS,
  nextHlc,
  observeHlc,
  parseHlc,
} from './hlc'

const DEVICE_PUB = 'ab'.repeat(32)
const OTHER_DEVICE_PUB = 'cd'.repeat(32)
const BASE_MS = 1_700_000_000_000

describe('parseHlc', () => {
  it('parses a well-formed HLC string', () => {
    const hlc = formatHlc(BASE_MS, 7, DEVICE_PUB)
    expect(parseHlc(hlc)).toEqual({ wallMs: BASE_MS, counter: 7, devicePub: DEVICE_PUB })
  })

  it('pads wall milliseconds to 15 digits and the counter to 6 digits', () => {
    const hlc = formatHlc(42, 3, DEVICE_PUB)
    expect(hlc).toBe(`000000000000042-000003-${DEVICE_PUB}`)
  })

  it('rejects malformed strings', () => {
    expect(parseHlc('')).toBeNull()
    expect(parseHlc('1700000000000000-000001-ab')).toBeNull()
    expect(parseHlc('not-an-hlc')).toBeNull()
    expect(parseHlc(`170000000000000-000001-${'g'.repeat(64)}`)).toBeNull()
  })
})

describe('nextHlc', () => {
  it('advances the wall clock and resets the counter', () => {
    const clock = createHybridClock(DEVICE_PUB, BASE_MS)
    const first = nextHlc(clock, BASE_MS + 5_000)
    expect(first.hlc).toBe(formatHlc(BASE_MS + 5_000, 0, DEVICE_PUB))
    expect(first.clock).toEqual({ devicePub: DEVICE_PUB, lastWallMs: BASE_MS + 5_000, lastCounter: 0 })
  })

  it('increments the counter when the wall clock does not advance', () => {
    const clock = createHybridClock(DEVICE_PUB, BASE_MS)
    const first = nextHlc(clock, BASE_MS)
    const second = nextHlc(first.clock, BASE_MS)
    const third = nextHlc(second.clock, BASE_MS)
    expect(first.hlc).toBe(formatHlc(BASE_MS, 1, DEVICE_PUB))
    expect(second.hlc).toBe(formatHlc(BASE_MS, 2, DEVICE_PUB))
    expect(third.hlc).toBe(formatHlc(BASE_MS, 3, DEVICE_PUB))
  })

  it('never issues the same timestamp twice, even if the wall clock goes backwards', () => {
    let clock = createHybridClock(DEVICE_PUB, BASE_MS)
    const issued: string[] = []
    for (let step = 0; step < 10; step += 1) {
      // The wall clock jumps back and forth; the HLC must still strictly increase.
      const tick = nextHlc(clock, BASE_MS - (step % 3))
      clock = tick.clock
      issued.push(tick.hlc)
    }
    for (let index = 1; index < issued.length; index += 1) {
      expect(compareHlc(issued[index - 1], issued[index])).toBeLessThan(0)
    }
  })
})

describe('observeHlc', () => {
  it('jumps ahead when the observed clock is newer', () => {
    const clock = createHybridClock(DEVICE_PUB, BASE_MS)
    const remote = formatHlc(BASE_MS + 60_000, 3, OTHER_DEVICE_PUB)
    const observed = observeHlc(clock, remote)
    // Observing counter 3 keeps the local counter one above it; the next tick
    // increments again, so the local clock is always strictly ahead.
    const next = nextHlc(observed, BASE_MS)
    expect(next.hlc).toBe(formatHlc(BASE_MS + 60_000, 5, DEVICE_PUB))
  })

  it('stays above an observation in the same millisecond', () => {
    let clock = createHybridClock(DEVICE_PUB, BASE_MS)
    clock = nextHlc(clock, BASE_MS).clock
    const remote = formatHlc(BASE_MS, 41, OTHER_DEVICE_PUB)
    const observed = observeHlc(clock, remote)
    const next = nextHlc(observed, BASE_MS)
    expect(parseHlc(next.hlc)?.counter).toBeGreaterThan(41)
  })

  it('ticks when the local clock is already ahead', () => {
    let clock = createHybridClock(DEVICE_PUB, BASE_MS)
    clock = nextHlc(clock, BASE_MS).clock
    clock = nextHlc(clock, BASE_MS).clock
    const remote = formatHlc(BASE_MS - 5_000, 9, OTHER_DEVICE_PUB)
    const observed = observeHlc(clock, remote)
    const next = nextHlc(observed, BASE_MS)
    // Two ticks left the counter at 2, observing ticked it to 3, the next tick
    // issues 4 — still strictly increasing.
    expect(parseHlc(next.hlc)).toEqual({ wallMs: BASE_MS, counter: 4, devicePub: DEVICE_PUB })
  })

  it('ignores invalid strings', () => {
    const clock = createHybridClock(DEVICE_PUB, BASE_MS)
    expect(observeHlc(clock, 'garbage')).toEqual(clock)
  })
})

describe('compareHlc', () => {
  it('orders by wall clock first', () => {
    expect(compareHlc(formatHlc(1, 999_999, DEVICE_PUB), formatHlc(2, 0, DEVICE_PUB))).toBeLessThan(0)
  })

  it('orders by counter when the wall clock ties', () => {
    expect(compareHlc(formatHlc(BASE_MS, 1, DEVICE_PUB), formatHlc(BASE_MS, 2, DEVICE_PUB))).toBeLessThan(0)
  })

  it('orders by device key as a final tie breaker', () => {
    expect(compareHlc(formatHlc(BASE_MS, 1, DEVICE_PUB), formatHlc(BASE_MS, 1, OTHER_DEVICE_PUB))).toBeLessThan(0)
  })
})

describe('isFutureHlc', () => {
  it('accepts present and recent timestamps', () => {
    expect(isFutureHlc(formatHlc(BASE_MS, 0, DEVICE_PUB), BASE_MS)).toBe(false)
    expect(isFutureHlc(formatHlc(BASE_MS - MAX_CLOCK_SKEW_MS, 0, DEVICE_PUB), BASE_MS)).toBe(false)
  })

  it('accepts skew up to exactly 24 hours', () => {
    expect(isFutureHlc(formatHlc(BASE_MS + MAX_CLOCK_SKEW_MS, 0, DEVICE_PUB), BASE_MS)).toBe(false)
  })

  it('quarantines timestamps more than 24 hours ahead', () => {
    expect(isFutureHlc(formatHlc(BASE_MS + MAX_CLOCK_SKEW_MS + 1, 0, DEVICE_PUB), BASE_MS)).toBe(true)
  })
})
