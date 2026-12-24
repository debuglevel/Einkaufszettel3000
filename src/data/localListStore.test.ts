import "fake-indexeddb/auto";

import { describe, it, expect } from 'vitest'
import { createAppDatabase } from './db'
import type { AppDatabase } from './db'
import { createOpsRepository } from './opsRepository'
import { LocalListStore } from './localListStore'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import { TEMPORARY_GROUP_ID } from './temporaryGroup'

const TEST_NOW = 1_700_000_000_000

async function createStore(): Promise<{ database: AppDatabase; store: LocalListStore }> {
  const database = createAppDatabase()
  const repository = createOpsRepository(database)
  const device = await loadOrCreateDeviceIdentity(database)
  const store = new LocalListStore({ repository, device, groupId: TEMPORARY_GROUP_ID, now: () => TEST_NOW })
  await store.init()
  return { database, store }
}

describe('LocalListStore', () => {
  it('adds an item and shows it as a tile', async () => {
    const { database, store } = await createStore()
    const itemId = await store.addItem('Milch')
    const tiles = await store.getTiles()
    expect(tiles.listName).toBe('Einkauf')
    expect(tiles.items).toEqual([{ itemId, name: 'Milch', qty: { amount: 1, unit: 'Stk' }, done: false }])
    await database.delete()
  })

  it('checks an item: tile disappears, uncheck brings it back', async () => {
    const { database, store } = await createStore()
    const itemId = await store.addItem('Milch')
    expect((await store.getTiles()).items).toHaveLength(1)
    await store.checkItem(itemId)
    expect((await store.getTiles()).items).toEqual([])
    await store.undoCheckItem(itemId)
    expect((await store.getTiles()).items).toHaveLength(1)
    await database.delete()
  })

  it('deletes an item and restores it', async () => {
    const { database, store } = await createStore()
    const itemId = await store.addItem('Milch')
    await store.deleteItem(itemId)
    expect((await store.getTiles()).items).toEqual([])
    await store.restoreItem(itemId)
    expect((await store.getTiles()).items.map((item) => item.name)).toEqual(['Milch'])
    await database.delete()
  })

  it('survives reload: operations persist in IndexedDB across a fresh store', async () => {
    const database = createAppDatabase()
    const repository = createOpsRepository(database)
    const device = await loadOrCreateDeviceIdentity(database)
    const store = new LocalListStore({ repository, device, groupId: TEMPORARY_GROUP_ID, now: () => TEST_NOW })
    await store.init()
    await store.addItem('Brot')
    await database.delete() // simulate reload: close and reopen same IndexedDB database

    const database2 = createAppDatabase()
    const repository2 = createOpsRepository(database2)
    const device2 = await loadOrCreateDeviceIdentity(database2)
    const freshStore = new LocalListStore({ repository: repository2, device: device2, groupId: TEMPORARY_GROUP_ID, now: () => TEST_NOW })
    await freshStore.init()
    const tiles = await freshStore.getTiles()
    expect(tiles.items.map((item) => item.name)).toEqual(['Brot'])
    await database2.delete()
  })
})

