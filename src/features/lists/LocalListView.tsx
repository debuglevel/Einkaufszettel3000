import { useCallback, useEffect, useRef, useState } from 'react'
import styles from './localList.module.css'
import { useLocalList } from './useLocalList'
import { selectList, selectOpenItems } from '../../domain/selectors'
import { sortItems } from '../../domain/sort'
import type { SortMode } from '../../domain/sort'
import { searchItems } from '../../domain/search'
import { tagFilter, CROSS_TAGS } from '../../domain/tagFilters'
import { visibleListIds, toggleListId, type ListSelection } from '../../domain/listFilter'
import { parseItemInput } from '../../lib/parseInput'
import { loadTapBehaviour, saveTapBehaviour, loadListFilter, saveListFilter } from '../../lib/settings'
import { targetListKey } from '../../lib/settings'
import type { TapBehaviour } from '../../lib/settings'
import ListTile from './ListTile'
import ItemMenu from './ItemMenu'
import type { ItemMenuAction } from './ItemMenu'
import ItemDetailView from './ItemDetailView'
import type { ItemHistoryEntry } from '../../domain/itemHistory'

export default function LocalListView() {
  const {
    state,
    error,
    loading,
    addItem,
    checkItem,
    undoCheckItem,
    deleteItem,
    setAtHome,
    createList,
    getItemHistory,
  } = useLocalList()
  const [newItemName, setNewItemName] = useState('')
  const [undoItemId, setUndoItemId] = useState<string | null>(null)
  const [tapBehaviour, setTapBehaviour] = useState<TapBehaviour>('check')
  const [menuItemId, setMenuItemId] = useState<string | null>(null)
  const [detailItemId, setDetailItemId] = useState<string | null>(null)
  const [detailHistory, setDetailHistory] = useState<ItemHistoryEntry[]>([])
  const [sortMode, setSortMode] = useState<SortMode>('category')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTags, setActiveTags] = useState<string[]>([])
  const [listSelection, setListSelection] = useState<ListSelection>('all')
  const [listFilterOpen, setListFilterOpen] = useState(false)
  const [newListName, setNewListName] = useState('')
  const [targetListId, setTargetListId] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(targetListKey())
      return stored ?? 'default-list'
    } catch {
      return 'default-list'
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(targetListKey(), targetListId)
    } catch {
      // ignore storage errors
    }
  }, [targetListId])
  const listSelectionLoaded = useRef(false)

  useEffect(() => {
    const handleSettingsChange = (event: Event) => {
      const detail = (event as CustomEvent).detail as { behaviour?: unknown } | null
      if (detail !== null && (detail.behaviour === 'check' || detail.behaviour === 'details')) {
        setTapBehaviour(detail.behaviour)
      }
    }
    window.addEventListener('settings-changed', handleSettingsChange)
    setTapBehaviour(loadTapBehaviour())
    return () => window.removeEventListener('settings-changed', handleSettingsChange)
  }, [])

  useEffect(() => {
    if (listSelectionLoaded.current || state === null) {
      return
    }
    const ids = Object.keys(state.lists).filter((id) => state.lists[id]?.deleted === false)
    if (ids.length > 0) {
      listSelectionLoaded.current = true
      setListSelection(loadListFilter(ids))
    }
  }, [state])

  const handleAdd = useCallback(async () => {
    const name = newItemName.trim()
    if (name === '') {
      return
    }
    const parsed = parseItemInput(name)
    setNewItemName('')
    await addItem(parsed.name, parsed.qty ?? undefined, targetListId)
  }, [newItemName, addItem, targetListId])

  const handleCheck = useCallback(
    async (itemId: string) => {
      setUndoItemId(itemId)
      await checkItem(itemId)
    },
    [checkItem],
  )

  const handleUndo = useCallback(() => {
    if (undoItemId !== null) {
      setUndoItemId(null)
      void undoCheckItem(undoItemId)
    }
  }, [undoItemId, undoCheckItem])

  const openDetail = useCallback(
    async (itemId: string) => {
      setDetailItemId(itemId)
      setDetailHistory(await getItemHistory(itemId))
    },
    [getItemHistory],
  )

  const closeDetail = useCallback(() => {
    setDetailItemId(null)
    setDetailHistory([])
  }, [])

  const handleMenuSelect = useCallback(
    (action: ItemMenuAction) => {
      if (action === 'details' && menuItemId !== null) {
        void openDetail(menuItemId)
      } else if (action === 'abcheck' && menuItemId !== null) {
        void handleCheck(menuItemId)
      } else if (action === 'delete' && menuItemId !== null) {
        void deleteItem(menuItemId)
      }
      setMenuItemId(null)
    },
    [menuItemId, openDetail, handleCheck, deleteItem],
  )

  const toggleTapBehaviour = useCallback(() => {
    const next: TapBehaviour = tapBehaviour === 'check' ? 'details' : 'check'
    setTapBehaviour(next)
    saveTapBehaviour(next)
  }, [tapBehaviour])

  const handleListToggle = useCallback(
    (listId: string) => {
      if (state === null) {
        return
      }
      const ids = Object.keys(state.lists).filter((id) => state.lists[id]?.deleted === false)
      const next = toggleListId(listSelection, listId, ids)
      setListSelection(next)
      saveListFilter(next)
    },
    [state, listSelection],
  )

  const handleCreateList = useCallback(async () => {
    const name = newListName.trim()
    if (name === '') {
      return
    }
    setNewListName('')
    await createList(name)
  }, [newListName, createList])


  if (loading) {
    return <p className={styles.loading}>Lädt…</p>
  }
  if (error !== null) {
    return <p className={styles.error}>{error}</p>
  }
  if (state === null) {
    return <p className={styles.empty}>Keine Daten.</p>
  }

  const list = selectList(state, 'default-list')
  const listIds = Object.keys(state.lists).filter((id) => state.lists[id]?.deleted === false)
  const visibleLists = visibleListIds(listIds, listSelection)
  const items = visibleLists.flatMap((id) => selectOpenItems(state, id))

  const searchResultIds = searchQuery.trim() !== ''
    ? new Set(searchItems(state, searchQuery, 'default-list').map((entry) => entry.itemId))
    : null
  const visibleItems = items.filter((item) => {
    if (searchResultIds !== null && !searchResultIds.has(item.itemId)) {
      return false
    }
    if (activeTags.length > 0 && !tagFilter(item.categoryId, activeTags)) {
      return false
    }
    return true
  })
  const displayedItems = sortMode === 'manual' ? visibleItems : sortItems(visibleItems, sortMode)
  const menuItem = menuItemId !== null ? state.items[menuItemId] : undefined
  const detailItem = detailItemId !== null ? state.items[detailItemId] : undefined
  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>Einkaufszettel</h1>
        <button
          type="button"
          className={styles.tapToggle}
          onClick={toggleTapBehaviour}
          aria-label={`Tippen: ${tapBehaviour === 'check' ? 'Abhaken' : 'Details'}`}
        >
          Tippen: {tapBehaviour === 'check' ? 'Abhaken' : 'Details'}
        </button>
        <button
          type="button"
          className={styles.tapToggle}
          onClick={() => setListFilterOpen((previous) => !previous)}
          aria-label="Listenfilter öffnen"
        >
          Listen
        </button>
      </header>
      <form
        className={styles.addForm}
        onSubmit={(event) => {
          event.preventDefault()
          void handleAdd()
        }}
      >
        <input
          className={styles.input}
          value={newItemName}
          onChange={(event) => setNewItemName(event.target.value)}
          placeholder="Artikel hinzufügen"
          aria-label="Artikel hinzufügen"
        />
        <select
          className={styles.sortSelect}
          value={targetListId}
          onChange={(event) => setTargetListId(event.target.value)}
          aria-label="Ziel-Liste"
        >
          {listIds.map((listId) => (
            <option key={listId} value={listId}>{state.lists[listId]?.name ?? listId}</option>
          ))}
        </select>
        <button type="submit" className={styles.addButton}>
          Hinzufügen
        </button>
      </form>
      {list === null || items.length === 0 ? <p className={styles.empty}>Die Liste ist leer.</p> : null}
      {list !== null && items.length > 0 && displayedItems.length === 0 ? (
        <p className={styles.empty}>Keine Treffer.</p>
      ) : null}
      <div className={styles.filterBar}>
        <select
          className={styles.sortSelect}
          value={sortMode}
          onChange={(event) => setSortMode(event.target.value as SortMode)}
          aria-label="Sortierung"
        >
          <option value="category">Kategorie</option>
          <option value="A-Z">A–Z</option>
          <option value="recently-added">Zuletzt hinzugefügt</option>
          <option value="manual">Manuell</option>
        </select>
        <input
          className={styles.searchInput}
          type="search"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Suchen…"
          aria-label="Liste durchsuchen"
        />
        {CROSS_TAGS.map((tag) => (
          <button
            key={tag}
            type="button"
            className={activeTags.includes(tag) ? styles.tagChipActive : styles.tagChip}
            aria-pressed={activeTags.includes(tag)}
            onClick={() =>
              setActiveTags((previous) =>
                previous.includes(tag) ? previous.filter((active) => active !== tag) : [...previous, tag],
              )
            }
          >
            {tag}
          </button>
        ))}
      </div>
      {listFilterOpen ? (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 20,
        }}>
          <div style={{background: '#fff', padding: '20px', borderRadius: '8px', textAlign: 'center', maxWidth: '350px'}}>
            <h4 style={{margin: '0 0 12px 0'}}>Listenfilter</h4>
            {listIds.length === 0 ? (
              <p style={{margin: '8px 0'}}>Keine Listen vorhanden.</p>
            ) : (
              <div>
                {listIds.map((listId) => (
                  <label key={listId} style={{display: 'block', margin: '6px 0'}}>
                    <input
                      type="checkbox"
                      checked={visibleListIds([listId], listSelection).length > 0}
                      onChange={() => handleListToggle(listId)}
                      style={{marginRight: '6px'}}
                    />{state.lists[listId]?.name ?? listId}
                  </label>
                ))}
              </div>
            )}
            <button style={{marginRight: '8px'}} onClick={() => { setListSelection('all'); saveListFilter('all') }}>Alle</button>
            <button style={{marginLeft: '8px'}} onClick={() => { setListSelection('none'); saveListFilter('none') }}>Keine</button>
            {newListName ? null : (
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder="Neue Liste"
                style={{width: '100%', margin: '8px 0', padding: '4px'}}
              />
            )}
            <button onClick={() => handleCreateList()} style={{marginTop: '8px'}}>Neue Liste anlegen</button>
            <button style={{marginTop: '8px'}} onClick={() => setListFilterOpen(false)}>Schließen</button>
          </div>
        </div>
      ) : null}
      <ul className={styles.tiles}>
        {displayedItems.map((item) => (
          <ListTile
            key={item.itemId}
            itemId={item.itemId}
            name={item.name}
            qtyAmount={item.qty.amount}
            qtyUnit={item.qty.unit}
            onTapCheck={tapBehaviour === 'check'}
            onCheck={(itemId) => void handleCheck(itemId)}
            onOpenDetail={(itemId) => void openDetail(itemId)}
            onOpenMenu={(itemId) => setMenuItemId(itemId)}
          />
        ))}
      </ul>
      {undoItemId !== null ? (
        <div className={styles.snackbar}>
          Abgehakt. <button type="button" className={styles.undoButton} onClick={handleUndo}>Rückgängig</button>
        </div>
      ) : null}
      {menuItem !== undefined ? (
        <ItemMenu
          itemName={menuItem.name}
          onSelect={handleMenuSelect}
          onClose={() => setMenuItemId(null)}
        />
      ) : null}
      {detailItem !== undefined ? (
        <ItemDetailView
          item={{
            itemId: detailItem.itemId,
            name: detailItem.name,
            qty: detailItem.qty,
            atHome: detailItem.atHome,
            note: detailItem.note,
            listId: detailItem.listId,
            categoryId: detailItem.categoryId,
          }}
          history={detailHistory}
          onClose={closeDetail}
          onCheck={() => void handleCheck(detailItem.itemId)}
          onSetAtHome={(qty) => void setAtHome(detailItem.itemId, qty)}
        />
      ) : null}
      <p className={styles.hint}>Lokal gespeichert – funktioniert auch offline.</p>
    </div>
  )
}
