import { describe, it, expect } from 'vitest'
import { HEARTBEAT_INTERVAL_MS, OFFLINE_AFTER_MS, isDeviceOnline, isMemberOnline, lastSeenLabel } from './presence'

const NOW = 1_700_000_000_000

describe('HEARTBEAT_INTERVAL_MS', () => {
  it('is 15 s', () => {
    expect(HEARTBEAT_INTERVAL_MS).toBe(15_000)
  })
})

describe('OFFLINE_AFTER_MS', () => {
  it('is 40 s', () => {
    expect(OFFLINE_AFTER_MS).toBe(40_000)
  })
})

describe('isDeviceOnline', () => {
  it('is true within the offline window (e.g. 30 s ago)', () => {
    expect(isDeviceOnline(NOW - 30_000, NOW)).toBe(true)
  })

  it('is true right at the 40 s boundary', () => {
    expect(isDeviceOnline(NOW - OFFLINE_AFTER_MS, NOW)).toBe(true)
  })

  it('is false after the 40 s window', () => {
    expect(isDeviceOnline(NOW - OFFLINE_AFTER_MS - 1, NOW)).toBe(false)
  })

  it('is false when never seen (null)', () => {
    expect(isDeviceOnline(null, NOW)).toBe(false)
  })
})

describe('isMemberOnline', () => {
  it('is true when any device is online', () => {
    const devices = { dev1: NOW - 10_000, dev2: NOW - OFFLINE_AFTER_MS - 1 }
    expect(isMemberOnline(devices, NOW)).toBe(true)
  })

  it('is false when all devices are offline', () => {
    const devices = { dev1: NOW - OFFLINE_AFTER_MS - 1 }
    expect(isMemberOnline(devices, NOW)).toBe(false)
  })

  it('is false for an empty map', () => {
    expect(isMemberOnline({}, NOW)).toBe(false)
  })
})

describe('lastSeenLabel', () => {
  it('returns "nie" for never seen', () => {
    expect(lastSeenLabel(null, NOW)).toBe('nie')
  })

  it('shows seconds for recently seen', () => {
    expect(lastSeenLabel(NOW - 5_000, NOW)).toBe('vor 5 Sekunden')
    expect(lastSeenLabel(NOW - 1_000, NOW)).toBe('vor 1 Sekunde')
    expect(lastSeenLabel(NOW, NOW)).toBe('vor 0 Sekunden')
  })

  it('returns "seit heute" once outside the online window', () => {
    expect(lastSeenLabel(NOW - OFFLINE_AFTER_MS - 1, NOW)).toBe('seit heute')
    expect(lastSeenLabel(NOW - 60_000, NOW)).toBe('seit heute')
    expect(lastSeenLabel(NOW - 3 * 60_000, NOW)).toBe('seit heute')
  })
})
