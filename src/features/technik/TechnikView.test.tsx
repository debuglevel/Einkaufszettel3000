import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LiveSyncStatus } from '../../sync/liveSync'
import type { GroupState } from '../../domain/fold'

const mocks = vi.hoisted(() => {
  let status: LiveSyncStatus = { peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [], peerDevices: [] }
  let listener: ((next: LiveSyncStatus) => void) | null = null
  return {
    reconnectSync: vi.fn(async () => {}),
    syncNow: vi.fn(async () => {}),
    getStatus: () => status,
    setStatus: (next: LiveSyncStatus) => {
      status = next
      listener?.(next)
    },
    subscribe: (callback: (next: LiveSyncStatus) => void) => {
      listener = callback
      callback(status)
      return () => { listener = null }
    },
  }
})

vi.mock('../../sync/syncController', () => ({
  getSyncStatus: mocks.getStatus,
  subscribeSyncStatus: mocks.subscribe,
  reconnectSync: mocks.reconnectSync,
  syncNow: mocks.syncNow,
}))

const listController: { state: GroupState | null } & Record<string, unknown> = {
  state: null,
  getDevicePub: async () => 'abcdef0123456789'.repeat(2),
  getPendingChatMessageIds: async () => [],
  getOps: async () => [],
}

vi.mock('../../sync/groupContext', () => ({
  loadControlChain: async () => ({
    groupId: 'b'.repeat(64),
    headEventId: 'c'.repeat(64),
    state: { epoch: 2 },
    entries: [],
    bodies: [],
    orphaned: [],
  }),
}))

vi.mock('../lists/useLocalList', () => ({
  useLocalList: () => listController,
}))

import TechnikView, { buildDiagnostics, buildLogCopy, formatLogTime } from './TechnikView'
import { createLogger } from '../../lib/createLogger'

const writeText = vi.fn(async (_text: string) => {})

beforeEach(() => {
  mocks.setStatus({ peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [], peerDevices: [] })
  listController.state = null
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('TechnikView', () => {
  it('shows itself as the only connected device in German', async () => {
    render(<TechnikView />)
    expect(screen.getByText('Verbundene Geräte')).toBeDefined()
    expect(screen.getByTestId('peer-count').textContent).toBe('1')
    expect((await screen.findByTestId('peer-list')).textContent).toContain('(dieses Gerät) abcd')
    expect(screen.getByTestId('connection-path').textContent).toBe('unbekannt')
    expect(screen.getByTestId('last-sync').textContent).toBe('nie')
    expect(screen.getByTestId('relay-states').textContent).toBe('keine')
    expect((await screen.findByTestId('group-id')).textContent).toBe('bbbb')
    expect((await screen.findByTestId('group-epoch')).textContent).toBe('2')
  })

  it('lists connected devices with their name from the control chain', async () => {
    listController.state = { deviceNames: { ['1234567890abcdef'.repeat(2)]: 'Handy' } } as unknown as GroupState
    mocks.setStatus({
      peers: 1,
      lastSyncAt: null,
      error: null,
      path: 'direkt',
      relayStates: [],
      peerDevices: [{ peerId: 'peer-1', devicePub: '1234567890abcdef'.repeat(2) }],
    })
    render(<TechnikView />)
    expect(screen.getByTestId('peer-count').textContent).toBe('2')
    const list = (await screen.findByTestId('peer-list')).textContent ?? ''
    expect(list).toContain('(dieses Gerät) abcd')
    expect(list).toContain('Handy')
  })

  it('falls back to the shortened key and marks unidentified devices', async () => {
    mocks.setStatus({
      peers: 2,
      lastSyncAt: null,
      error: null,
      path: null,
      relayStates: [],
      peerDevices: [
        { peerId: 'peer-1', devicePub: '1234567890abcdef'.repeat(2) },
        { peerId: 'peer-2', devicePub: null },
      ],
    })
    render(<TechnikView />)
    expect(screen.getByTestId('peer-count').textContent).toBe('3')
    const list = (await screen.findByTestId('peer-list')).textContent ?? ''
    expect(list).toContain('1234')
    expect(list).toContain('Unbekanntes Gerät')
  })

  it('updates live when the sync status changes', async () => {
    render(<TechnikView />)
    expect(screen.getByTestId('peer-count').textContent).toBe('1')
    expect(await screen.findByTestId('device-key')).toBeDefined()
    act(() => {
      mocks.setStatus({ peers: 2, lastSyncAt: null, error: null, path: 'lokales Netz', relayStates: [], peerDevices: [] })
    })
    expect(screen.getByTestId('peer-count').textContent).toBe('3')
    expect(screen.getByTestId('connection-path').textContent).toBe('lokales Netz')
  })

  it('wires the buttons to reconnectSync and syncNow', async () => {
    render(<TechnikView />)
    expect(await screen.findByTestId('device-key')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Neu verbinden' }))
    fireEvent.click(screen.getByRole('button', { name: 'Jetzt synchronisieren' }))
    await waitFor(() => expect(mocks.reconnectSync).toHaveBeenCalledTimes(1))
    expect(mocks.syncNow).toHaveBeenCalledTimes(1)
  })

  it('copies diagnostics with the shown values and without secrets', async () => {
    mocks.setStatus({
      peers: 1,
      lastSyncAt: 1767000000000,
      error: null,
      path: 'direkt',
      relayStates: [{ url: 'ws://127.0.0.1:7000', state: 'open' }],
      peerDevices: [{ peerId: 'peer-1', devicePub: '1234567890abcdef'.repeat(2) }],
    })
    localStorage.setItem('einkaufszettel3000.live.pairSecret', 'super-secret-pair-value')
    render(<TechnikView />)
    expect(await screen.findByTestId('device-key')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Diagnose kopieren' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = writeText.mock.calls[0][0] as string
    expect(text).toContain('Verbundene Geräte: 2')
    expect(text).toContain('(dieses Gerät) abcd')
    expect(text).toContain('Verbunden: 1234')
    expect(text).toContain('Verbindungsweg: direkt')
    expect(text).toContain('ws://127.0.0.1:7000 (verbunden)')
    expect(text).toContain('Geräte-ID: abcdef0123456789abcdef0123456789')
    expect(text).not.toContain('super-secret-pair-value')
    expect(await screen.findByText('Diagnose kopiert.')).toBeDefined()
  })
})

describe('buildDiagnostics', () => {
  it('lists all values of SPEC §8.9 including this device', () => {
    const text = buildDiagnostics({
      appVersion: '1.0.0',
      commitHash: 'abc1234',
      devicePublicKey: 'pub',
      deviceNames: { peer: 'Handy' },
      group: 'bbbb',
      epoch: '2',
      status: {
        peers: 1,
        lastSyncAt: null,
        error: null,
        path: null,
        relayStates: [],
        peerDevices: [{ peerId: 'peer-1', devicePub: 'peer' }],
      },
      opsPerType: { 'item.create': 2 },
      totalOps: 2,
      pendingOps: 1,
      usageBytes: 2048,
      persisted: true,
    })
    expect(text).toContain('App-Version: 1.0.0')
    expect(text).toContain('git-Commit: abc1234')
    expect(text).toContain('Geräte-ID: pub')
    expect(text).toContain('Gruppe: bbbb')
    expect(text).toContain('Epoche: 2')
    expect(text).toContain('Verbundene Geräte: 2')
    expect(text).toContain('(dieses Gerät) pub')
    expect(text).toContain('Verbunden: Handy')
    expect(text).toContain('Verbindungsweg: unbekannt')
    expect(text).toContain('Relays: keine')
    expect(text).toContain('Letzte Synchronisierung: nie')
    expect(text).toContain('Op item.create: 2')
    expect(text).toContain('Datenbankgröße: 2 KB (2 Zeilen)')
    expect(text).toContain('Persistenter Speicher: ja')
  })
})

describe('TechnikView log section', () => {
  it('renders the log collapsed by default', () => {
    render(<TechnikView />)
    const section = screen.getByTestId('log-section') as HTMLDetailsElement
    expect(section.tagName).toBe('DETAILS')
    expect(section.open).toBe(false)
    expect(section.textContent).toContain('Log (')
  })

  it('shows the newest entries first after expanding', () => {
    const logger = createLogger('p2p')
    logger.info('first-log-entry-abc')
    logger.info('second-log-entry-abc')
    render(<TechnikView />)
    fireEvent.click(screen.getByText(/^Log \(/))
    const list = (screen.getByTestId('log-section').querySelector('ul')?.textContent) ?? ''
    expect(list).toContain('second-log-entry-abc')
    expect(list).toContain('first-log-entry-abc')
    expect(list.indexOf('second-log-entry-abc')).toBeLessThan(list.indexOf('first-log-entry-abc'))
  })

  it('filters entries by minimum level', () => {
    const logger = createLogger('p2p')
    logger.info('info-level-log-entry')
    logger.warn('warn-level-log-entry')
    render(<TechnikView />)
    fireEvent.click(screen.getByText(/^Log \(/))
    fireEvent.change(screen.getByLabelText('Log-Stufe filtern'), { target: { value: 'warn' } })
    const list = (screen.getByTestId('log-section').querySelector('ul')?.textContent) ?? ''
    expect(list).toContain('warn-level-log-entry')
    expect(list).not.toContain('info-level-log-entry')
  })

  it('copies the log without secrets', async () => {
    const logger = createLogger('sync')
    logger.info('sync finished with 3 ops')
    localStorage.setItem('einkaufszettel3000.live.pairSecret', 'top-secret-pair-value')
    render(<TechnikView />)
    fireEvent.click(screen.getByText(/^Log \(/))
    fireEvent.click(screen.getByRole('button', { name: 'Log kopieren' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = writeText.mock.calls.at(-1)?.[0] as string
    expect(text).toContain('[INFO] [sync] sync finished with 3 ops')
    expect(text).toContain(formatLogTime(Date.now()).slice(0, 2))
    expect(text).not.toContain('top-secret-pair-value')
    expect(await screen.findByText('Log kopiert.')).toBeDefined()
  })

  it('builds the copy text newest first with time, level and namespace', () => {
    // The view passes the buffer entries already newest first (getLogEntries()).
    const text = buildLogCopy([
      { timestampMs: new Date(2026, 0, 2, 11, 30, 16, 5).getTime(), level: 'error', namespace: 'sync', message: 'b' },
      { timestampMs: new Date(2026, 0, 2, 11, 30, 15, 250).getTime(), level: 'warn', namespace: 'p2p', message: 'a' },
    ])
    const lines = text.split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe('11:30:16.005 [ERROR] [sync] b')
    expect(lines[1]).toBe('11:30:15.250 [WARN] [p2p] a')
  })
})
