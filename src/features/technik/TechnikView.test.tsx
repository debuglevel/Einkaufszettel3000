import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LiveSyncStatus } from '../../sync/liveSync'

const mocks = vi.hoisted(() => {
  let status: LiveSyncStatus = { peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [] }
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

const listController = {
  getDevicePub: async () => 'abcdef0123456789'.repeat(2),
  getPendingChatMessageIds: async () => [],
  getOps: async () => [],
}

vi.mock('../lists/useLocalList', () => ({
  useLocalList: () => listController,
}))

import TechnikView, { buildDiagnostics, formatLastSync } from './TechnikView'

const writeText = vi.fn(async (_text: string) => {})

beforeEach(() => {
  mocks.setStatus({ peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [] })
  writeText.mockClear()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('TechnikView', () => {
  it('shows the zero-peer state and no sync time in German', async () => {
    render(<TechnikView />)
    expect(screen.getByText('Verbundene Geräte')).toBeDefined()
    expect(await screen.findByText('abcdef01…')).toBeDefined()
    expect(screen.getByTestId('peer-count').textContent).toBe('0')
    expect(screen.getByTestId('connection-path').textContent).toBe('unbekannt')
    expect(screen.getByTestId('last-sync').textContent).toBe('nie')
    expect(screen.getByTestId('relay-states').textContent).toBe('keine')
    await waitFor(() => expect(screen.getByTestId('app-version').textContent).not.toBe(''))
  })

  it('shows peers, path, relays and the real last sync time from the sync status', async () => {
    const lastSyncAt = Date.UTC(2026, 0, 2, 10, 30, 0)
    mocks.setStatus({
      peers: 1,
      lastSyncAt,
      error: null,
      path: 'direkt',
      relayStates: [{ url: 'ws://127.0.0.1:7000', state: 'open' }],
    })
    render(<TechnikView />)
    expect(await screen.findByText('abcdef01…')).toBeDefined()
    expect(screen.getByTestId('peer-count').textContent).toBe('1')
    expect(screen.getByTestId('connection-path').textContent).toBe('direkt')
    expect(screen.getByTestId('relay-states').textContent).toContain('ws://127.0.0.1:7000: verbunden')
    expect(screen.getByTestId('last-sync').textContent).toBe(formatLastSync(lastSyncAt))
  })

  it('updates live when the sync status changes', async () => {
    render(<TechnikView />)
    expect(await screen.findByText('abcdef01…')).toBeDefined()
    expect(screen.getByTestId('peer-count').textContent).toBe('0')
    act(() => {
      mocks.setStatus({ peers: 2, lastSyncAt: null, error: null, path: 'lokales Netz', relayStates: [] })
    })
    expect(screen.getByTestId('peer-count').textContent).toBe('2')
    expect(screen.getByTestId('connection-path').textContent).toBe('lokales Netz')
  })

  it('wires the buttons to reconnectSync and syncNow', async () => {
    render(<TechnikView />)
    expect(await screen.findByText('abcdef01…')).toBeDefined()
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
    })
    localStorage.setItem('einkaufszettel3000.live.pairSecret', 'super-secret-pair-value')
    render(<TechnikView />)
    expect(await screen.findByText('abcdef01…')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Diagnose kopieren' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = writeText.mock.calls[0][0] as string
    expect(text).toContain('Verbundene Geräte: 1')
    expect(text).toContain('Verbindungsweg: direkt')
    expect(text).toContain('ws://127.0.0.1:7000 (verbunden)')
    expect(text).toContain('Geräteschlüssel: abcdef0123456789abcdef0123456789')
    expect(text).not.toContain('super-secret-pair-value')
    expect(await screen.findByText('Diagnose kopiert.')).toBeDefined()
  })
})

describe('buildDiagnostics', () => {
  it('lists all values of SPEC §8.9', () => {
    const text = buildDiagnostics({
      appVersion: '1.0.0',
      commitHash: 'abc1234',
      devicePublicKey: 'pub',
      group: 'temporär (Standardgruppe)',
      epoch: '–',
      status: { peers: 0, lastSyncAt: null, error: null, path: null, relayStates: [] },
      opsPerType: { 'item.create': 2 },
      totalOps: 2,
      pendingOps: 1,
      usageBytes: 2048,
      persisted: true,
    })
    expect(text).toContain('App-Version: 1.0.0')
    expect(text).toContain('Commit: abc1234')
    expect(text).toContain('Geräteschlüssel: pub')
    expect(text).toContain('Verbundene Geräte: 0')
    expect(text).toContain('Verbindungsweg: unbekannt')
    expect(text).toContain('Relais: keine')
    expect(text).toContain('Letzte Synchronisierung: nie')
    expect(text).toContain('Op item.create: 2')
    expect(text).toContain('Datenbankgröße: 2 KB (2 Zeilen)')
    expect(text).toContain('Persistenter Speicher: ja')
  })
})
