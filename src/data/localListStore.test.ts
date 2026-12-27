import "fake-indexeddb/auto";

import { describe, it, expect } from 'vitest'
import { createAppDatabase } from './db'
import type { AppDatabase } from './db'
import { createOpsRepository } from './opsRepository'
import { LocalListStore, DEFAULT_LIST_ID, type MetaStore } from './localListStore'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import { TEMPORARY_GROUP_ID } from './temporaryGroup'

const TEST_NOW = 1_700_000_000_000

async function createStore(): Promise<{ database: AppDatabase; store: LocalListStore }> {
  const database = createAppDatabase()
  const repository = createOpsRepository(database)
  const device = await loadOrCreateDeviceIdentity(database)
  const meta: MetaStore = {
    get: async (key) => {
      const entry = await database.meta.get(key)
      return entry === undefined ? undefined : entry.value
    },
    put: async (key, value) => {
      await database.meta.put({ key, value })
    },
  }
  const store = new LocalListStore({ repository, device, groupId: TEMPORARY_GROUP_ID, now: () => TEST_NOW, meta })
  await store.init()
  return { database, store }
}

describe('LocalListStore', () => {
  it('adds an item and shows it as a tile', async () => {
    const { database, store } = await createStore()
    const itemId = await store.addItem('Milch')
    const tiles = await store.getTiles()
    expect(tiles.listName).toBe('alles mögliche')
    expect(tiles.items).toEqual([{ itemId, name: 'Milch', qty: { amount: 1, unit: 'Stück' }, done: false }])
    await database.delete()
  })

  it('deletes a list and moves its items to the default list', async () => {
    const { database, store } = await createStore()
    const listId = await store.createList('Extra')
    const openItemId = await store.addItem('Kaffee', { amount: 1, unit: 'Stück' }, listId)
    const checkedItemId = await store.addItem('Zucker', { amount: 1, unit: 'Stück' }, listId)
    await store.checkItem(checkedItemId)

    await store.deleteList(listId)

    const state = await store.loadState()
    expect(state.lists[listId]?.deleted).toBe(true)
    // Open and checked items survive in the default list.
    expect(state.items[openItemId]?.listId).toBe(DEFAULT_LIST_ID)
    expect(state.items[checkedItemId]?.listId).toBe(DEFAULT_LIST_ID)
    expect(state.items[checkedItemId]?.done).toBe(true)

    // The default list cannot be deleted.
    await store.deleteList(DEFAULT_LIST_ID)
    const stateAfter = await store.loadState()
    expect(stateAfter.lists[DEFAULT_LIST_ID]?.deleted).toBe(false)
    await database.delete()
  })

  it('renames a list via list.update', async () => {
    const { database, store } = await createStore()
    const listId = await store.createList('Wochenende')
    await store.renameList(listId, 'Wocheneinkauf')
    const state = await store.loadState()
    expect(state.lists[listId]?.name).toBe('Wocheneinkauf')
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
    database.close() // simulate reload: close the connection, keep the data

    const database2 = createAppDatabase()
    const repository2 = createOpsRepository(database2)
    const device2 = await loadOrCreateDeviceIdentity(database2)
    const freshStore = new LocalListStore({ repository: repository2, device: device2, groupId: TEMPORARY_GROUP_ID, now: () => TEST_NOW })
    await freshStore.init()
    const tiles = await freshStore.getTiles()
    expect(tiles.items.map((item) => item.name)).toEqual(['Brot'])
    await database2.delete()
  })

  it('stores chain preferences as "oft"/"selten" (SPEC §9)', async () => {
    const { database, store } = await createStore()
    expect(await store.getChainPreferences()).toEqual({})
    await store.setChainPreference('REWE', false)
    const prefs = await store.getChainPreferences()
    expect(prefs['REWE']).toBe(false)
    await database.delete()
  })

  it('chains with preferences default to "oft" and are extensible', async () => {
    const { database, store } = await createStore()
    await store.setChainPreference('dm', false)
    const chains = await store.getChainsWithPreferences()
    expect(chains.map((chain) => chain.id)).toEqual(['REWE', 'ALDI', 'Lidl', 'Kaufland', 'dm'])
    expect(chains.find((chain) => chain.id === 'dm')?.oft).toBe(false)
    expect(chains.find((chain) => chain.id === 'REWE')?.oft).toBe(true)
    expect(chains.find((chain) => chain.id === 'dm')?.type).toBe('drugstore')
    await database.delete()
  })

  it('selects a chain for store view and persists it', async () => {
    const { database, store } = await createStore()
    expect(await store.getSelectedChain()).toBeNull()
    await store.selectChain('ALDI')
    expect(await store.getSelectedChain()).toBe('ALDI')
    await store.selectChain(null)
    expect(await store.getSelectedChain()).toBeNull()
    await database.delete()
  })
})

describe('LocalListStore chat messages', () => {
  it('sends a chat message, stores it in state and records it as pending', async () => {
    const { database, store } = await createStore()
    const messageId = await store.sendChatMessage('Hallo!')
    const state = await store.loadState()
    expect(state.chatMessages[messageId]?.text).toBe('Hallo!')
    expect(await store.getPendingChatMessageIds()).toEqual([messageId])
    await database.delete()
  })

  it('rejects empty and too long messages', async () => {
    const { database, store } = await createStore()
    await expect(store.sendChatMessage('   ')).rejects.toThrow()
    await expect(store.sendChatMessage('a'.repeat(2001))).rejects.toThrow()
    expect(await store.getPendingChatMessageIds()).toEqual([])
    await database.delete()
  })

  it('marks a chat message as sent after confirmation', async () => {
    const { database, store } = await createStore()
    const messageId = await store.sendChatMessage('Hallo!')
    expect(await store.getPendingChatMessageIds()).toEqual([messageId])
    await store.confirmChatMessageSent(messageId)
    expect(await store.getPendingChatMessageIds()).toEqual([])
    await database.delete()
  })

  it('stores and retrieves the last read chat HLC', async () => {
    const { database, store } = await createStore()
    expect(await store.getChatLastReadHlc()).toBeNull()
    const messageId = await store.sendChatMessage('Hallo!')
    const state = await store.loadState()
    const message = state.chatMessages[messageId]
    expect(message).toBeDefined()
    await store.setChatLastReadHlc(message!.hlc)
    expect(await store.getChatLastReadHlc()).toBe(message!.hlc)
    await database.delete()
  })
})

