import 'fake-indexeddb/auto'

import { describe, expect, it } from 'vitest'
import { generateSecretKey } from 'nostr-tools/pure'
import type { SimplePool } from 'nostr-tools/pool'
import { createMailboxCoordinator } from './mailbox'
import type { SignedOp } from '../domain/types'
import { createAppDatabase } from '../data/db'

describe('publishNowStrict', () => {
  const payloadKey = 'ab'.repeat(32)

  function makeCoordinator(pool: unknown) {
    const database = createAppDatabase(`einkaufszettel3000-test-mailbox-strict-${Math.random().toString(36).slice(2)}`)
    const coordinator = createMailboxCoordinator({
      database,
      signerSecretKey: generateSecretKey(),
      groupId: 'group-1',
      payloadKey,
      mailboxTopic: 'topic-1',
      relayUrls: ['wss://relay.example'],
      getOwnOps: async () => [
        {
          kind: 9900,
          pubkey: 'a'.repeat(64),
          content: JSON.stringify({ groupId: 'group-1', seq: 1, hlc: 'h', type: 'item.check', payload: { itemId: 'i1' } }),
          id: 'id1',
          sig: 'sig',
          tags: [],
          created_at: 1,
        } as unknown as SignedOp,
      ],
      getControlEntries: async () => [],
      onControlEntries: async () => {},
      onOps: async () => {},
      pool: pool as unknown as SimplePool,
    })
    return { database, coordinator }
  }

  it('resolves when a relay accepts every chunk', async () => {
    const { database, coordinator } = makeCoordinator({ publish: () => [Promise.resolve('id')] })
    await expect(coordinator.publishNowStrict()).resolves.toBeUndefined()
    await database.delete()
  })

  it('throws when every relay rejects the chunk', async () => {
    const { database, coordinator } = makeCoordinator({ publish: () => [Promise.reject(new Error('offline'))] })
    await expect(coordinator.publishNowStrict()).rejects.toThrow('Kein Relay hat die Daten angenommen.')
    await database.delete()
  })

})
