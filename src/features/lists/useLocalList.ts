import { useCallback, useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { getAppDatabase } from '../../data/appDatabase'
import { createOpsRepository } from '../../data/opsRepository'
import { LocalListStore, type MetaStore } from '../../data/localListStore'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import { ensureGroupContext, loadControlChain } from '../../sync/groupContext'
import type { GroupState } from '../../domain/fold'
import type { ItemSymbol, Quantity, SignedOp } from '../../domain/types'
import type { ChainDef } from '../../domain/store'
import type { ItemHistoryEntry } from '../../domain/itemHistory'
import { itemHistory } from '../../domain/itemHistory'

export interface LocalListController {
  state: GroupState | null
  error: string | null
  loading: boolean
  refresh(): Promise<void>
  addItem(name: string, qty?: Quantity, listId?: string, symbol?: ItemSymbol | null): Promise<void>
  createList(name: string, color?: string): Promise<void>
  renameList(listId: string, name: string): Promise<void>
  deleteList(listId: string): Promise<void>
  checkItem(itemId: string): Promise<void>
  undoCheckItem(itemId: string): Promise<void>
  deleteItem(itemId: string): Promise<void>
  updateItemDetails(
    itemId: string,
    fields: { name?: string; qty?: Quantity; note?: string; categoryId?: string; listId?: string; symbol?: ItemSymbol | null },
  ): Promise<void>
  renameDevice(name: string): Promise<void>
  setProfileName(memberId: string, name: string): Promise<void>
  /** Maps every known device pubkey to its member id (from the control chain). */
  getMemberIdsByDevicePub(): Promise<Record<string, string>>
  setAtHome(itemId: string, qty: Quantity | null): Promise<void>
  getItemHistory(itemId: string): Promise<ItemHistoryEntry[]>
  getOps(): Promise<SignedOp[]>
  sendChatMessage(text: string): Promise<void>
  getPendingChatMessageIds(): Promise<string[]>
  confirmChatMessageSent(messageId: string): Promise<void>
  getChatLastReadHlc(): Promise<string | null>
  setChatLastReadHlc(hlc: string): Promise<void>
  getChainPreferences(): Promise<Record<string, boolean>>
  setChainPreference(chainId: string, oft: boolean): Promise<void>
  getSelectedChain(): Promise<string | null>
  selectChain(chainId: string | null): Promise<void>
  getChainsWithPreferences(): Promise<ChainDef[]>
  importRecipe(
    ingredients: { name: string; amount?: number; unit?: string }[],
    source: { kind: 'recipe'; url?: string; title: string; importedAt: string },
    listId?: string,
  ): Promise<string[]>
  getDevicePub(): Promise<string | null>
}

let pendingStore: Promise<LocalListStore> | null = null

/** Opens the store once; a failed attempt (e.g. during a join flow) is retried. */
function storePromise(): Promise<LocalListStore> {
  pendingStore ??= openStore().catch((cause: unknown) => {
    pendingStore = null
    throw cause
  })
  return pendingStore
}

async function openStore(): Promise<LocalListStore> {
  const database = getAppDatabase()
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
  // One group context for ops, control chain, live sync and mailbox (Task 2).
  const context = await ensureGroupContext(database, device)
  if (context === null) {
    throw new Error('Ein Beitritt wird gerade erwartet – öffne den Einladungslink erneut.')
  }
  const store = new LocalListStore({
    repository,
    device,
    groupId: context.groupId,
    meta,
    getControlState: async () => (await loadControlChain(database)).state,
  })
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
      const store = await (storePromise())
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

  // Reload silently when ops change, e.g. because another device synced.
  useEffect(() => {
    const subscription = liveQuery(() => getAppDatabase().ops.count()).subscribe(() => {
      void (storePromise())
        .then((store) => store.loadState())
        .then(setState)
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler'))
    })
    return () => subscription.unsubscribe()
  }, [])

  const run = useCallback(
    async (action: (store: LocalListStore) => Promise<void>) => {
      try {
        const store = await (storePromise())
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
    (name: string, qty?: Quantity, listId?: string, symbol?: ItemSymbol | null) => run(async (store) => {
      await store.addItem(name, qty ?? { amount: 1, unit: 'Stk' }, undefined, listId, symbol)
    }),
    [run],
  )
  const deleteList = useCallback(
    async (listId: string) => {
      const store = await (storePromise())
      await store.deleteList(listId)
    },
    [],
  )

  const renameList = useCallback(
    async (listId: string, name: string) => {
      const store = await (storePromise())
      await store.renameList(listId, name)
    },
    [],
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
  const updateItemDetails = useCallback(
    (itemId: string, fields: { name?: string; qty?: Quantity; note?: string; categoryId?: string; listId?: string }) =>
      run(async (store) => store.updateItemDetails(itemId, fields)),
    [run],
  )
  const renameDevice = useCallback(
    (name: string) => run(async (store) => store.renameDevice(name)),
    [run],
  )
  const setProfileName = useCallback(
    (memberId: string, name: string) => run(async (store) => store.setProfileName(memberId, name)),
    [run],
  )

  const setAtHome = useCallback(
    async (itemId: string, qty: Quantity | null) => {
      try {
        const store = await (storePromise())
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

  const getOps = useCallback(async (): Promise<SignedOp[]> => {
    try {
      const store = await (storePromise())
      return await store.getOps()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      return []
    }
  }, [pendingStore, openStore, setError])

  /** Maps every known device pubkey to its member id (from the control chain state). */
  const getMemberIdsByDevicePub = useCallback(async (): Promise<Record<string, string>> => {
    const controlState = (await loadControlChain(getAppDatabase())).state
    const map: Record<string, string> = {}
    for (const [devicePub, device] of Object.entries(controlState.devices)) {
      map[devicePub] = device.memberId
    }
    return map
  }, [])

  const getItemHistory = useCallback(async (itemId: string): Promise<ItemHistoryEntry[]> => {
    try {
      const store = await (storePromise())
      const ops = await store.getOps()
      const entries = itemHistory(ops, itemId)
      if (entries.length === 0) return entries
      // Enrich with the person (profile via member id) and the device name (user feedback).
      const [state, memberIdsByDevicePub] = await Promise.all([
        store.loadState(),
        getMemberIdsByDevicePub(),
      ])
      return entries.map((entry) => {
        const memberId = memberIdsByDevicePub[entry.devicePub]
        return {
          ...entry,
          deviceName: state?.deviceNames[entry.devicePub] ?? null,
          memberName: memberId !== undefined ? state?.profiles[memberId]?.name ?? null : null,
        }
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      return []
    }
  }, [pendingStore, openStore, setError, getMemberIdsByDevicePub])

  const sendChatMessage = useCallback(
    (text: string) => run(async (store) => {
      await store.sendChatMessage(text)
    }),
    [run],
  )

  const getPendingChatMessageIds = useCallback(async (): Promise<string[]> => {
    try {
      const store = await (storePromise())
      return await store.getPendingChatMessageIds()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      return []
    }
  }, [pendingStore, openStore, setError])

  const confirmChatMessageSent = useCallback(
    (messageId: string) => run(async (store) => {
      await store.confirmChatMessageSent(messageId)
    }),
    [run],
  )

  const getChatLastReadHlc = useCallback(async (): Promise<string | null> => {
    try {
      const store = await (storePromise())
      return await store.getChatLastReadHlc()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      return null
    }
  }, [pendingStore, openStore, setError])

  const setChatLastReadHlc = useCallback(
    (hlc: string) => run(async (store) => {
      await store.setChatLastReadHlc(hlc)
    }),
    [run],
  )

  // ---- Store chains (SPEC §9) ----

  const getChainPreferences = useCallback(
    async (): Promise<Record<string, boolean>> => {
      const store = await (storePromise())
      return store.getChainPreferences()
    },
    [],
  )

  const setChainPreference = useCallback(
    async (chainId: string, oft: boolean) => {
      const store = await (storePromise())
      await store.setChainPreference(chainId, oft)
    },
    [],
  )

  const getSelectedChain = useCallback(
    async (): Promise<string | null> => {
      const store = await (storePromise())
      return store.getSelectedChain()
    },
    [],
  )

  const selectChain = useCallback(
    async (chainId: string | null) => {
      const store = await (storePromise())
      await store.selectChain(chainId)
    },
    [],
  )

  const getChainsWithPreferences = useCallback(
    async (): Promise<ChainDef[]> => {
      const store = await (storePromise())
      return store.getChainsWithPreferences()
    },
    [],
  )

  const importRecipe = useCallback(
    async (
      ingredients: { name: string; amount?: number; unit?: string }[],
      source: { kind: 'recipe'; url?: string; title: string; importedAt: string },
      listId?: string,
    ): Promise<string[]> => {
      try {
        const store = await (storePromise())
        const itemIds = await store.importRecipe(ingredients, source, listId)
        setState(await store.loadState())
        setError(null)
        return itemIds
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
        return []
      }
    },
    [],
  )

  const getDevicePub = useCallback(async (): Promise<string | null> => {
    try {
      const store = await (storePromise())
      return store.getDevicePub()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      return null
    }
  }, [pendingStore, openStore, setError])

  return {
    state,
    error,
    loading,
    refresh,
    addItem,
    createList,
    renameList,
    deleteList,
    checkItem,
    undoCheckItem,
    deleteItem,
    updateItemDetails,
    renameDevice,
    getMemberIdsByDevicePub,
    setProfileName,
    setAtHome,
    getItemHistory,
    sendChatMessage,
    getPendingChatMessageIds,
    confirmChatMessageSent,
    getChatLastReadHlc,
    setChatLastReadHlc,
    getDevicePub,
    getChainPreferences,
    setChainPreference,
    getSelectedChain,
    selectChain,
    getChainsWithPreferences,
    importRecipe,
    getOps,
  }
}

