import { describe, expect, it } from 'vitest'
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import type { OpsRepository } from '../data/opsRepository'
import { collectRelayStates, createLiveSync } from './liveSync'
import type { LiveSyncStatus } from './liveSync'
import type { joinRoom } from 'trystero'

const emptyRepository: OpsRepository = {
  getAllOps: async () => [],
  putOp: async () => {},
  bulkPutOps: async () => {},
  clearOps: async () => {},
  deleteOp: async () => {},
}

interface FakeAction {
  send(data: unknown, options?: { target?: string }): Promise<void>
  onMessage(handler: (data: unknown, context: { peerId: string }) => void): void
}

interface FakeRoomHarness {
  join: typeof joinRoom
  sent: (action: string) => unknown[]
  deliver: (action: string, data: unknown, peerId: string) => void
  peerJoins: (peerId: string) => void
  peerLeaves: (peerId: string) => void
}

/** Minimal stand-in for a Trystero room with captured actions and peer handlers. */
function createFakeRoomHarness(): FakeRoomHarness {
  const sentByAction = new Map<string, unknown[]>()
  const messageHandlers = new Map<string, (data: unknown, context: { peerId: string }) => void>()
  let joinHandler: ((context: { peerId: string }) => void) | null = null
  let leaveHandler: ((context: { peerId: string }) => void) | null = null
  let peers: Record<string, unknown> = {}
  const room = {
    makeAction: (name: string): FakeAction => {
      sentByAction.set(name, [])
      return {
        send: async (data: unknown) => { sentByAction.get(name)?.push(data) },
        onMessage: (handler: (data: unknown, context: { peerId: string }) => void) => {
          messageHandlers.set(name, handler)
        },
      }
    },
    getPeers: () => peers,
    onPeerJoin: (handler: (context: { peerId: string }) => void) => { joinHandler = handler },
    onPeerLeave: (handler: (context: { peerId: string }) => void) => { leaveHandler = handler },
    onError: () => {},
    leave: async () => { peers = {} },
  }
  return {
    join: (() => room) as unknown as typeof joinRoom,
    sent: (action: string) => sentByAction.get(action) ?? [],
    deliver: (action: string, data: unknown, peerId: string) => {
      messageHandlers.get(action)?.(data, { peerId })
    },
    peerJoins: (peerId: string) => {
      peers = { ...peers, [peerId]: {} }
      joinHandler?.({ peerId })
    },
    peerLeaves: (peerId: string) => {
      const next = { ...peers }
      delete next[peerId]
      peers = next
      leaveHandler?.({ peerId })
    },
  }
}

interface SyncOptions {
  authorisedDevices?: string[]
}

function createSync(harness: FakeRoomHarness, statuses: LiveSyncStatus[], options: SyncOptions = {}): ReturnType<typeof createLiveSync> {
  return createLiveSync({
    repository: emptyRepository,
    devicePub: 'a'.repeat(64),
    deviceSecretKey: generateSecretKey(),
    groupId: 'group-1',
    appId: 'test-app',
    roomId: 'room',
    roomPassword: 'password',
    onStatus: (status) => { statuses.push(status) },
    join: harness.join,
    relaySockets: () => ({}),
    getGroupOps: async () => [],
    isDeviceAuthorised: (devicePub) => options.authorisedDevices?.includes(devicePub) ?? true,
  })
}

const tick = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0) })

/** Builds a signed §6.1 hello event for a device key. */
function signedHello(secretKey: Uint8Array, roomId = 'room'): Record<string, unknown> {
  const event = finalizeEvent(
    { kind: 9902, tags: [], content: JSON.stringify({ roomId, controlHead: null }), created_at: Math.floor(Date.now() / 1000) },
    secretKey,
  )
  return { ...event }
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
    const sync = createSync(createFakeRoomHarness(), statuses)
    await tick()
    const latest = statuses[statuses.length - 1]
    expect(latest.relayStates).toEqual([])
    expect(latest.peerDevices).toEqual([])
    expect(latest.lastSyncAt).toBeNull()
    expect(latest.peers).toBe(0)
    await sync.stop()
  })

  it('sends a signed hello on peer join and lists the verified device', async () => {
    const harness = createFakeRoomHarness()
    const statuses: LiveSyncStatus[] = []
    const sync = createSync(harness, statuses)
    await tick()

    harness.peerJoins('peer-1')
    await tick()
    expect(harness.sent('hello')).toHaveLength(1)
    const unannounced = statuses[statuses.length - 1]
    expect(unannounced.peerDevices).toEqual([{ peerId: 'peer-1', devicePub: null }])

    const joinerSecretKey = generateSecretKey()
    const joinerPublicKey = getPublicKey(joinerSecretKey)
    harness.deliver('hello', signedHello(joinerSecretKey), 'peer-1')
    await tick()
    const announced = statuses[statuses.length - 1]
    expect(announced.peerDevices).toEqual([{ peerId: 'peer-1', devicePub: joinerPublicKey }])
    // After verification the vector exchange starts (§6.1).
    expect(harness.sent('vv')).toHaveLength(1)
    expect(announced.peers).toBe(1)
    await sync.stop()
  })

  it('ignores malformed and unauthorised hellos (no data flows)', async () => {
    const harness = createFakeRoomHarness()
    const statuses: LiveSyncStatus[] = []
    const knownSecretKey = generateSecretKey()
    const authorised = [getPublicKey(knownSecretKey)]
    const sync = createSync(harness, statuses, { authorisedDevices: authorised })
    await tick()

    harness.peerJoins('peer-1')
    harness.deliver('hello', { devicePub: 'not-an-event' }, 'peer-1')
    const foreignSecretKey = generateSecretKey()
    harness.deliver('hello', signedHello(foreignSecretKey), 'peer-1')
    await tick()
    const latest = statuses[statuses.length - 1]
    expect(latest.peerDevices).toEqual([{ peerId: 'peer-1', devicePub: null }])
    // No vector, no control chain: the unauthorised device receives nothing.
    expect(harness.sent('vv')).toEqual([])
    expect(harness.sent('ctrl')).toEqual([])
    expect(harness.sent('invites')).toEqual([])

    // The authorised peer is answered.
    harness.deliver('hello', signedHello(knownSecretKey), 'peer-1')
    await tick()
    expect(harness.sent('vv')).toHaveLength(1)
    await sync.stop()
  })

  it('removes peers from the list on leave', async () => {
    const harness = createFakeRoomHarness()
    const statuses: LiveSyncStatus[] = []
    const sync = createSync(harness, statuses)
    await tick()

    harness.peerJoins('peer-1')
    const secretKey = generateSecretKey()
    harness.deliver('hello', signedHello(secretKey), 'peer-1')
    expect(statuses[statuses.length - 1].peerDevices).toHaveLength(1)

    harness.peerLeaves('peer-1')
    const afterLeave = statuses[statuses.length - 1]
    expect(afterLeave.peerDevices).toEqual([])
    expect(afterLeave.peers).toBe(0)
    await sync.stop()
  })

  it('keeps two verified peers apart by their device keys', async () => {
    const harness = createFakeRoomHarness()
    const statuses: LiveSyncStatus[] = []
    const sync = createSync(harness, statuses)
    await tick()

    harness.peerJoins('peer-1')
    harness.peerJoins('peer-2')
    const firstKey = generateSecretKey()
    const secondKey = generateSecretKey()
    harness.deliver('hello', signedHello(firstKey), 'peer-1')
    harness.deliver('hello', signedHello(secondKey), 'peer-2')
    const latest = statuses[statuses.length - 1]
    expect(latest.peers).toBe(2)
    expect(latest.peerDevices).toEqual([
      { peerId: 'peer-1', devicePub: getPublicKey(firstKey) },
      { peerId: 'peer-2', devicePub: getPublicKey(secondKey) },
    ])
    await sync.stop()
  })
})
