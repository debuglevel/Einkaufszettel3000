import type { DevicePublicKey, HlcString } from './types'

/** Wall milliseconds are padded to 15 digits, the counter to 6 digits. */
const WALL_MS_WIDTH = 15
const COUNTER_WIDTH = 6
export const HLC_PATTERN = /^(\d{15})-(\d{6})-([0-9a-f]{64})$/

/** Ops whose clock is more than 24 h ahead of the local wall clock are quarantined (SPEC §4.1). */
export const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000

export interface ParsedHlc {
  wallMs: number
  counter: number
  devicePub: DevicePublicKey
}

export interface HybridClockState {
  devicePub: DevicePublicKey
  lastWallMs: number
  lastCounter: number
}

export interface HlcTick {
  hlc: HlcString
  clock: HybridClockState
}

export function parseHlc(hlc: HlcString): ParsedHlc | null {
  const match = HLC_PATTERN.exec(hlc)
  if (!match) {
    return null
  }
  const counter = Number.parseInt(match[2], 10)
  if (counter > 999_999) {
    return null
  }
  return {
    wallMs: Number.parseInt(match[1], 10),
    counter,
    devicePub: match[3],
  }
}

export function isValidHlc(hlc: string): hlc is HlcString {
  return parseHlc(hlc) !== null
}

export function formatHlc(wallMs: number, counter: number, devicePub: DevicePublicKey): HlcString {
  return `${String(wallMs).padStart(WALL_MS_WIDTH, '0')}-${String(counter).padStart(COUNTER_WIDTH, '0')}-${devicePub}`
}

/**
 * Total order over HLC strings. The fixed-width layout makes plain string
 * comparison correct: wall clock first, then counter, then device key as tie
 * breaker.
 */
export function compareHlc(a: HlcString, b: HlcString): number {
  if (a < b) {
    return -1
  }
  if (a > b) {
    return 1
  }
  return 0
}

export function createHybridClock(devicePub: DevicePublicKey, nowMs: number): HybridClockState {
  return { devicePub, lastWallMs: Math.max(0, nowMs), lastCounter: 0 }
}

/**
 * Issue the next timestamp for the local device: max(wall clock, last seen)
 * with a strictly increasing counter.
 */
export function nextHlc(clock: HybridClockState, nowMs: number): HlcTick {
  if (nowMs > clock.lastWallMs) {
    const advanced: HybridClockState = { devicePub: clock.devicePub, lastWallMs: nowMs, lastCounter: 0 }
    return { hlc: formatHlc(nowMs, 0, clock.devicePub), clock: advanced }
  }
  const nextCounter = clock.lastCounter + 1
  if (nextCounter > 999_999) {
    // Counter exhausted for this millisecond: force the clock one millisecond
    // ahead so the counter can restart. Keeps the format valid and the order
    // strictly increasing.
    const forcedWallMs = clock.lastWallMs + 1
    const forced: HybridClockState = { devicePub: clock.devicePub, lastWallMs: forcedWallMs, lastCounter: 0 }
    return { hlc: formatHlc(forcedWallMs, 0, clock.devicePub), clock: forced }
  }
  const ticked: HybridClockState = { devicePub: clock.devicePub, lastWallMs: clock.lastWallMs, lastCounter: nextCounter }
  return { hlc: formatHlc(clock.lastWallMs, nextCounter, clock.devicePub), clock: ticked }
}

/** Observe a remote timestamp so the local clock is guaranteed to be ahead of it. */
export function observeHlc(clock: HybridClockState, observed: HlcString): HybridClockState {
  const parsed = parseHlc(observed)
  if (!parsed) {
    return clock
  }
  if (parsed.wallMs > clock.lastWallMs) {
    return { devicePub: clock.devicePub, lastWallMs: parsed.wallMs, lastCounter: parsed.counter + 1 }
  }
  if (parsed.wallMs === clock.lastWallMs) {
    return {
      devicePub: clock.devicePub,
      lastWallMs: clock.lastWallMs,
      lastCounter: Math.max(clock.lastCounter, parsed.counter) + 1,
    }
  }
  // Our clock is already ahead of the observation; still tick the counter so the
  // next local timestamp strictly follows causality.
  return { devicePub: clock.devicePub, lastWallMs: clock.lastWallMs, lastCounter: clock.lastCounter + 1 }
}

/** True when the HLC's wall clock is further than `maxSkewMs` ahead of `nowMs`. */
export function isFutureHlc(hlc: HlcString, nowMs: number, maxSkewMs: number = MAX_CLOCK_SKEW_MS): boolean {
  const parsed = parseHlc(hlc)
  if (!parsed) {
    return false
  }
  return parsed.wallMs > nowMs + maxSkewMs
}
