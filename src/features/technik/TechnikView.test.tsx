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

vi.mock('../lists/useLocalList', () => ({
  useLocalList: () => listController,
}))

import TechnikView, { buildDiagnostics } from './TechnikView'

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
    expect(screen.getByText('Verbundene Geräte (inkl. dieses Geräts)')).toBeDefined()
    expect(screen.getByTestId('peer-count').textContent).toBe('1')
    expect((await screen.findByTestId('peer-list')).textContent).toContain('Dieses Gerät (abcdef01…)')
    expect(screen.getByTestId('connection-path').textContent).toBe('unbekannt')
    expect(screen.getByTestId('last-sync').textContent).toBe('nie')
    expect(screen.getByTestId('relay-states').textContent).toBe('keine')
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
    expect(list).toContain('Dieses Gerät (abcdef01…)')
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
    expect(list).toContain('12345678…')
    expect(list).toContain('Unbekanntes Gerät')
  })

  it('updates live when the sync status changes', async () => {
    render(<TechnikView />)
    expect(screen.getByTestId('peer-count').textContent).toBe('1')
    expect(await screen.findByText('abcdef01…')).toBeDefined()
    act(() => {
      mocks.setStatus({ peers: 2, lastSyncAt: null, error: null, path: 'lokales Netz', relayStates: [], peerDevices: [] })
    })
    expect(screen.getByTestId('peer-count').textContent).toBe('3')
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
      peerDevices: [{ peerId: 'peer-1', devicePub: '1234567890abcdef'.repeat(2) }],
    })
    localStorage.setItem('einkaufszettel3000.live.pairSecret', 'super-secret-pair-value')
    render(<TechnikView />)
    expect(await screen.findByText('abcdef01…')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Diagnose kopieren' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = writeText.mock.calls[0][0] as string
    expect(text).toContain('Verbundene Geräte: 2 (inkl. dieses Geräts)')
    expect(text).toContain('Dieses Gerät: abcdef01…')
    expect(text).toContain('Verbunden: 12345678…')
    expect(text).toContain('Verbindungsweg: direkt')
    expect(text).toContain('ws://127.0.0.1:7000 (verbunden)')
    expect(text).toContain('Geräteschlüssel: abcdef0123456789abcdef0123456789')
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
      group: 'temporär (Standardgruppe)',
      epoch: '–',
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
    expect(text).toContain('Commit: abc1234')
    expect(text).toContain('Geräteschlüssel: pub')
    expect(text).toContain('Verbundene Geräte: 2 (inkl. dieses Geräts)')
    expect(text).toContain('Dieses Gerät: pub…')
    expect(text).toContain('Verbunden: Handy')
    expect(text).toContain('Verbindungsweg: unbekannt')
    expect(text).toContain('Relais: keine')
    expect(text).toContain('Letzte Synchronisierung: nie')
    expect(text).toContain('Op item.create: 2')
    expect(text).toContain('Datenbankgröße: 2 KB (2 Zeilen)')
    expect(text).toContain('Persistenter Speicher: ja')
  })
})
