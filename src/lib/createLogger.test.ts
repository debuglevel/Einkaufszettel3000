import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLogger, getLogEntries, setMinimumLogLevel, subscribeToLogEntries } from './createLogger'

afterEach(() => {
  vi.restoreAllMocks()
  setMinimumLogLevel('info')
})

describe('createLogger console output (unchanged, SPEC §13)', () => {
  it('writes the prefixed message to the matching console method', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const logger = createLogger('p2p')
    logger.info('peer connected')
    logger.warn('connection lost')
    expect(info).toHaveBeenCalledTimes(1)
    expect(info.mock.calls[0][0]).toContain('[p2p] [INFO] peer connected')
    expect(warn.mock.calls[0][0]).toContain('[p2p] [WARN] connection lost')
  })

  it('still filters the console by the minimum level', () => {
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    setMinimumLogLevel('warn')
    createLogger('sync').debug('internal detail')
    expect(debug).not.toHaveBeenCalled()
  })
})

describe('log buffer', () => {
  it('captures entries with level, namespace, message and timestamp', () => {
    const before = Date.now()
    createLogger('p2p').info('peer connected')
    const entry = getLogEntries().find((candidate) => candidate.message === 'peer connected')
    expect(entry).toBeDefined()
    expect(entry?.level).toBe('info')
    expect(entry?.namespace).toBe('p2p')
    expect(entry?.timestampMs).toBeGreaterThanOrEqual(before)
    expect(entry?.timestampMs).toBeLessThanOrEqual(Date.now())
  })

  it('buffers debug entries even when the console filters them', () => {
    setMinimumLogLevel('warn')
    const debug = vi.spyOn(console, 'debug').mockImplementation(() => {})
    createLogger('sync').debug('vector exchange started')
    expect(debug).not.toHaveBeenCalled()
    expect(getLogEntries().some((entry) => entry.message === 'vector exchange started')).toBe(true)
  })

  it('returns the newest entries first', () => {
    const logger = createLogger('ops')
    logger.info('first-ops-entry')
    logger.info('second-ops-entry')
    const entries = getLogEntries()
    expect(entries[0].message).toBe('second-ops-entry')
    expect(entries[1].message).toBe('first-ops-entry')
  })

  it('keeps at most the last 200 entries', () => {
    const logger = createLogger('ops')
    for (let index = 0; index < 210; index += 1) {
      logger.info(`ring-${index}`)
    }
    const entries = getLogEntries()
    expect(entries).toHaveLength(200)
    expect(entries[0].message).toBe('ring-209')
    expect(entries.at(-1)?.message).toBe('ring-10')
  })

  it('notifies subscribers on every entry until unsubscribed', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToLogEntries(listener)
    createLogger('relay').info('relay connected')
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    createLogger('relay').info('relay lost')
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
