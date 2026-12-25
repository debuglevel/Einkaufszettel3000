import { useCallback, useEffect, useState } from 'react'
import { createAppDatabase } from '../../data/db'
import { createOpsRepository } from '../../data/opsRepository'
import { LocalListStore } from '../../data/localListStore'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import { TEMPORARY_GROUP_ID } from '../../data/temporaryGroup'
import type { GroupState } from '../../domain/fold'
import type { Quantity } from '../../domain/types'
import type { ItemHistoryEntry } from '../../domain/itemHistory'
import { itemHistory } from '../../domain/itemHistory'

export interface LocalListController {
  state: GroupState | null
  error: string | null
  loading: boolean
  refresh(): Promise<void>
  addItem(name: string, qty?: Quantity, listId?: string): Promise<void>
  createList(name: string, color?: string): Promise<void>
  checkItem(itemId: string): Promise<void>
  undoCheckItem(itemId: string): Promise<void>
  deleteItem(itemId: string): Promise<void>
  setAtHome(itemId: string, qty: Quantity): Promise<void>
  getItemHistory(itemId: string): Promise<ItemHistoryEntry[]>
}

let pendingStore: Promise<LocalListStore> | null = null

async function openStore(): Promise<LocalListStore> {
  const database = createAppDatabase()
  const repository = createOpsRepository(database)
  const device = await loadOrCreateDeviceIdentity(database)
  const store = new LocalListStore({ repository, device, groupId: TEMPORARY_GROUP_ID })
  await store.init()
  return store
}

export function useLocalList(): LocalListController {
  const [state, setState] = useState<GroupState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      setLoading(true)
      const store = await (pendingStore ??= openStore())
      setState(await store.loadState())
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const run = useCallback(
    async (action: (store: LocalListStore) => Promise<void>) => {
      try {
        const store = await (pendingStore ??= openStore())
        await action(store)
        setState(await store.loadState())
        setError(null)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      }
    },
    [],
  )

  const addItem = useCallback(
    (name: string, qty?: Quantity, listId?: string) => run(async (store) => {
      await store.addItem(name, qty ?? { amount: 1, unit: 'Stk' }, undefined, listId)
    }),
    [run],
  )
  const createList = useCallback(
    (name: string, color?: string) => run(async (store) => {
      await store.createList(name, color)
    }),
    [run],
  )
  const checkItem = useCallback(
    (itemId: string) => run(async (store) => store.checkItem(itemId)),
    [run],
  )
  const undoCheckItem = useCallback(
    (itemId: string) => run(async (store) => store.undoCheckItem(itemId)),
    [run],
  )
  const deleteItem = useCallback(
    (itemId: string) => run(async (store) => store.deleteItem(itemId)),
    [run],
  )

  const setAtHome = useCallback(
    async (itemId: string, qty: Quantity) => {
      try {
        const store = await (pendingStore ??= openStore())
        await store.setAtHome(itemId, qty)
        setState(await store.loadState())
        setError(null)
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      } finally {
        setLoading(false)
      }
    },
    [pendingStore, openStore, run],
  )

  const getItemHistory = useCallback(async (itemId: string): Promise<ItemHistoryEntry[]> => {
    try {
      const store = await (pendingStore ??= openStore())
      const ops = await store.getOps()
      return itemHistory(ops, itemId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      return []
    }
  }, [pendingStore, openStore, setError])

  return { state, error, loading, refresh, addItem, createList, checkItem, undoCheckItem, deleteItem, setAtHome, getItemHistory }
}

