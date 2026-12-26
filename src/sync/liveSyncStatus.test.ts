import { describe, expect, it } from 'vitest'
import type { OpsRepository } from '../data/opsRepository'
import { collectRelayStates, createLiveSync } from './liveSync'
import type { LiveSyncStatus } from './liveSync'
import type { joinRoom } from 'trystero'

const emptyRepository: OpsRepository = {
  getAllOps: async () => [],
  putOp: async () => {},
  bulkPutOps: async () => {},
  clearOps: async () => {},
}

/** Minimal stand-in for a Trystero room: no signalling, no peers. */
function createFakeJoin(): typeof joinRoom {
  const handlers: Record<string, () => void> = {}
  const room = {
    makeAction: () => ({ send: async () => {}, onMessage: () => {} }),
    getPeers: () => ({}),
    onPeerJoin: (handler: () => void) => { handlers['join'] = handler },
    onPeerLeave: () => {},
    onError: () => {},
    leave: async () => {},
  }
  return (() => room) as unknown as typeof joinRoom
}

describe('collectRelayStates', () => {
  it('maps socket readyState to a relay state', () => {
    const sockets = {
      'ws://a.test': { readyState: 1 } as WebSocket,
      'ws://b.test': { readyState: 0 } as WebSocket,
      'ws://c.test': { readyState: 2 } as WebSocket,
      'ws://d.test': { readyState: 3 } as WebSocket,
    }
    expect(collectRelayStates(sockets)).toEqual([
      { url: 'ws://a.test', state: 'open' },
      { url: 'ws://b.test', state: 'connecting' },
      { url: 'ws://c.test', state: 'closing' },
      { url: 'ws://d.test', state: 'closed' },
    ])
  })
})

describe('createLiveSync status', () => {
  it('reports the signalling relay states and starts with no sync time', async () => {
    const statuses: LiveSyncStatus[] = []
    const sync = createLiveSync({
      repository: emptyRepository,
      devicePub: 'device-public-key',
      groupId: 'default-group',
      appId: 'test-app',
      roomId: 'room',
      roomPassword: 'password',
      onStatus: (status) => { statuses.push(status) },
      join: createFakeJoin(),
      relaySockets: () => ({ 'ws://relay.test': { readyState: 1 } as WebSocket }),
    })
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    const latest = statuses[statuses.length - 1]
    expect(latest.relayStates).toEqual([{ url: 'ws://relay.test', state: 'open' }])
    expect(latest.lastSyncAt).toBeNull()
    expect(latest.peers).toBe(0)
    await sync.stop()
  })
})
