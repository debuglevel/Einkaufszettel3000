import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { useLocalList } from './useLocalList'
import { selectList, selectOpenItems, selectCheckedItems } from '../../domain/selectors'
import { sortItems } from '../../domain/sort'
import type { SortMode } from '../../domain/sort'
import { searchItems } from '../../domain/search'
import { tagFilter, CROSS_TAGS } from '../../domain/tagFilters'
import { visibleListIds, toggleListId, type ListSelection } from '../../domain/listFilter'
import { toBuyQuantity } from '../../domain/quantity'
import type { ItemState } from '../../domain/fold'
import { parseItemInput } from '../../lib/parseInput'
import { loadEmojiWatermarkStyle, loadGrouping, saveGrouping } from '../../lib/settings'
import type { EmojiWatermarkStyle, GroupingSetting } from '../../lib/settings'
import { groupItems } from '../../domain/grouping'
import type { ItemGroupNode } from '../../domain/grouping'
import GroupingView from '../grouping/GroupingView'
import { DEFAULT_LIST_ID } from '../../data/localListStore'
import { loadTapBehaviour, loadListFilter, saveListFilter } from '../../lib/settings'
import { targetListKey } from '../../lib/settings'
import type { TapBehaviour } from '../../lib/settings'
import ListTile from './ListTile'
import ItemMenu from './ItemMenu'
import type { ItemMenuAction } from './ItemMenu'
import ItemDetailView from './ItemDetailView'
import InlineEditableName from '../../ui/InlineEditableName'
import EmojiPickerView from './EmojiPickerView'
import { guessItemEmoji } from '../../domain/itemEmoji'
import { recallEmoji, rememberEmoji } from '../../lib/emojiMemory'
import type { ItemHistoryEntry } from '../../domain/itemHistory'

/** A grouping node rendered as heading plus either nested groups or a tile grid. */
function TileGroup(props: {
  group: ItemGroupNode
  depth: number
  watermarkStyle: EmojiWatermarkStyle
  onTapCheck: boolean
  onCheck: (itemId: string) => void
  onOpenDetail: (itemId: string) => void
  onOpenMenu: (itemId: string) => void
}): ReactElement {
  const heading = props.depth === 0
    ? 'text-sm font-bold'
    : 'text-xs font-bold text-ink-muted'
  return (
    <section>
      <h3 className={heading}>
        {props.group.emoji !== null ? `${props.group.emoji} ` : ''}{props.group.label}
      </h3>
      {props.group.subgroups.length > 0 ? (
        <div className="mt-2 flex flex-col gap-3">
          {props.group.subgroups.map((subgroup) => (
            <TileGroup
              key={subgroup.label}
              group={subgroup}
              depth={props.depth + 1}
              watermarkStyle={props.watermarkStyle}
              onTapCheck={props.onTapCheck}
              onCheck={props.onCheck}
              onOpenDetail={props.onOpenDetail}
              onOpenMenu={props.onOpenMenu}
            />
          ))}
        </div>
      ) : (
        <ul className="mt-2 grid grid-cols-4 gap-2">
          {props.group.items.map((item) => (
            <ListTile
              key={item.itemId}
              itemId={item.itemId}
              name={item.name}
              qtyAmount={toBuyQuantity(item.qty, item.atHome).amount}
              qtyUnit={toBuyQuantity(item.qty, item.atHome).unit}
              categoryId={item.categoryId}
              note={item.note}
              symbol={item.symbol}
              watermarkStyle={props.watermarkStyle}
              onTapCheck={props.onTapCheck}
              onCheck={props.onCheck}
              onOpenDetail={props.onOpenDetail}
              onOpenMenu={props.onOpenMenu}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

export default function LocalListView() {
  const {
    state,
    error,
    loading,
    addItem,
    checkItem,
    undoCheckItem,
    deleteItem,
    updateItemDetails,
    setAtHome,
    createList,
    renameList,
    deleteList,
    getItemHistory,
  } = useLocalList()
  const [newItemName, setNewItemName] = useState('')
  const [undoItemId, setUndoItemId] = useState<string | null>(null)
  const [tapBehaviour, setTapBehaviour] = useState<TapBehaviour>('check')
  const [menuItemId, setMenuItemId] = useState<string | null>(null)
  const [emojiPickerItemId, setEmojiPickerItemId] = useState<string | null>(null)
  const [detailItemId, setDetailItemId] = useState<string | null>(null)
  const [renamingListId, setRenamingListId] = useState<string | null>(null)
  const [groupings, setGroupings] = useState<GroupingSetting[]>(() => loadGrouping())
  const [watermarkStyle, setWatermarkStyle] = useState<EmojiWatermarkStyle>(() => loadEmojiWatermarkStyle())
  const [groupingOpen, setGroupingOpen] = useState(false)

  const updateGroupings = (next: GroupingSetting[]): void => {
    setGroupings(next)
    saveGrouping(next)
  }
  const [detailHistory, setDetailHistory] = useState<ItemHistoryEntry[]>([])
  const [sortMode, setSortMode] = useState<SortMode>('category-asc')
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
      const detail = (event as CustomEvent).detail as { behaviour?: unknown; watermarkStyle?: unknown } | null
      if (detail !== null && (detail.behaviour === 'check' || detail.behaviour === 'details')) {
        setTapBehaviour(detail.behaviour)
      }
      if (detail !== null && typeof detail.watermarkStyle === 'string') {
        setWatermarkStyle(detail.watermarkStyle as EmojiWatermarkStyle)
      }
    }
    window.addEventListener('settings-changed', handleSettingsChange)
    setTapBehaviour(loadTapBehaviour())
    setWatermarkStyle(loadEmojiWatermarkStyle())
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
    // Symbol: the remembered choice wins, otherwise the lexicon guess (user feedback).
    const recalled = recallEmoji(parsed.name)
    const symbol = recalled !== null ? { kind: 'emoji' as const, emoji: recalled } : guessItemEmoji(parsed.name)
    await addItem(parsed.name, parsed.qty ?? undefined, targetListId, symbol)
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
      } else if (action === 'reactivate' && menuItemId !== null) {
        void undoCheckItem(menuItemId)
      } else if (action === 'symbol' && menuItemId !== null) {
        setEmojiPickerItemId(menuItemId)
        return
      } else if (action === 'delete' && menuItemId !== null) {
        void deleteItem(menuItemId)
      }
      setMenuItemId(null)
    },
    [menuItemId, openDetail, handleCheck, undoCheckItem, deleteItem],
  )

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
    return <p className="py-8 text-center text-ink-muted">Lädt…</p>
  }
  if (error !== null) {
    return <p className="py-8 text-center font-semibold text-danger">{error}</p>
  }
  if (state === null) {
    return <p className="py-8 text-center text-ink-muted">Keine Daten.</p>
  }

  const list = selectList(state, 'default-list')
  const listIds = Object.keys(state.lists).filter((id) => state.lists[id]?.deleted === false)
  const visibleLists = visibleListIds(listIds, listSelection)
  const items = visibleLists.flatMap((id) => selectOpenItems(state, id))
  const checkedItems = visibleLists.flatMap((id) => selectCheckedItems(state, id))

  const searchResultIds = searchQuery.trim() !== ''
    ? new Set(searchItems(state, searchQuery, 'default-list').map((entry) => entry.itemId))
    : null
  const matchesViewFilters = (item: ItemState): boolean => {
    if (searchResultIds !== null && !searchResultIds.has(item.itemId)) {
      return false
    }
    if (activeTags.length > 0 && !tagFilter(item.categoryId, activeTags)) {
      return false
    }
    return true
  }
  const visibleItems = items.filter(matchesViewFilters)
  const visibleCheckedItems = checkedItems.filter(matchesViewFilters)
  const listNameFor = (listId: string): string => state.lists[listId]?.name ?? listId
  const displayedItems = sortMode === 'manual' ? visibleItems : sortItems(visibleItems, sortMode, listNameFor)
  const menuItem = menuItemId !== null ? state.items[menuItemId] : undefined
  const detailItem = detailItemId !== null ? state.items[detailItemId] : undefined
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <header className="flex items-center gap-2">
        <h1 className="text-lg font-bold">Einkaufszettel</h1>
        <div className="ml-auto flex gap-1">
          <button
            type="button"
            className="inline-flex min-h-12 items-center rounded-xl px-3 text-sm font-semibold text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
            onClick={() => setGroupingOpen(true)}
            aria-label="Gruppierung konfigurieren"
          >
            Gruppierung
          </button>
          <button
            type="button"
            className="inline-flex min-h-12 items-center rounded-xl px-3 text-sm font-semibold text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
            onClick={() => setListFilterOpen((previous) => !previous)}
            aria-label="Listenfilter öffnen"
          >
            Listen
          </button>
        </div>
      </header>

      <form
        className="card p-3"
        onSubmit={(event) => {
          event.preventDefault()
          void handleAdd()
        }}
      >
        <div className="flex gap-2">
          <input
            className="field flex-1"
            value={newItemName}
            onChange={(event) => setNewItemName(event.target.value)}
            placeholder="Artikel hinzufügen"
            aria-label="Artikel hinzufügen"
          />
          <select
            className="field w-auto max-w-28"
            value={targetListId}
            onChange={(event) => setTargetListId(event.target.value)}
            aria-label="Ziel-Liste"
          >
            {listIds.map((listId) => (
              <option key={listId} value={listId}>{state.lists[listId]?.name ?? listId}</option>
            ))}
          </select>
          <button type="submit" className="btn btn-primary shrink-0">
            Hinzufügen
          </button>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <select
          className="field w-auto"
          value={sortMode}
          onChange={(event) => setSortMode(event.target.value as SortMode)}
          aria-label="Sortierung"
        >
          <option value="list-asc">Liste A–Z</option>
          <option value="list-desc">Liste Z–A</option>
          <option value="name-asc">Name A–Z</option>
          <option value="name-desc">Name Z–A</option>
          <option value="newest">Am neuesten</option>
          <option value="oldest">Am ältesten</option>
          <option value="category-asc">Kategorie A–Z</option>
          <option value="category-desc">Kategorie Z–A</option>
          <option value="manual">Manuell</option>
        </select>
        <input
          className="field min-w-40 flex-1"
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
            className={activeTags.includes(tag) ? 'chip chip-active' : 'chip'}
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

      {list === null || (items.length === 0 && checkedItems.length === 0) ? (
        <div className="card p-8 text-center">
          <p aria-hidden="true" className="text-4xl">🛒</p>
          <p className="mt-2 font-semibold">Die Liste ist leer.</p>
          <p className="text-sm text-ink-muted">Füge oben deinen ersten Artikel hinzu.</p>
        </div>
      ) : null}
      {list !== null && items.length > 0 && displayedItems.length === 0 ? (
        <div className="card p-8 text-center">
          <p aria-hidden="true" className="text-4xl">🔍</p>
          <p className="mt-2 font-semibold">Keine Treffer.</p>
          <p className="text-sm text-ink-muted">Suche oder Filter anpassen.</p>
        </div>
      ) : null}

      {(() => {
        const enabledGroupingKinds = groupings.filter((grouping) => grouping.enabled).map((grouping) => grouping.kind)
        if (enabledGroupingKinds.length === 0 || visibleItems.length === 0) {
          return (
            <ul className="grid grid-cols-4 gap-2">
              {displayedItems.map((item) => (
                <ListTile
                  key={item.itemId}
                  itemId={item.itemId}
                  name={item.name}
                  qtyAmount={toBuyQuantity(item.qty, item.atHome).amount}
                  qtyUnit={toBuyQuantity(item.qty, item.atHome).unit}
                  categoryId={item.categoryId}
                  note={item.note}
                  symbol={item.symbol}
                  watermarkStyle={watermarkStyle}
                  onTapCheck={tapBehaviour === 'check'}
                  onCheck={(itemId) => void handleCheck(itemId)}
                  onOpenDetail={(itemId) => void openDetail(itemId)}
                  onOpenMenu={(itemId) => setMenuItemId(itemId)}
                />
              ))}
            </ul>
          )
        }
        return (
          <div className="flex flex-col gap-3">
            {groupItems(visibleItems, enabledGroupingKinds, (listId) => state.lists[listId]?.name ?? listId).map((group) => (
              <TileGroup
                key={group.label}
                group={group}
                depth={0}
                watermarkStyle={watermarkStyle}
                onTapCheck={tapBehaviour === 'check'}
                onCheck={(itemId) => void handleCheck(itemId)}
                onOpenDetail={(itemId) => void openDetail(itemId)}
                onOpenMenu={(itemId) => setMenuItemId(itemId)}
              />
            ))}
          </div>
        )
      })()}


      {visibleCheckedItems.length > 0 ? (
        <section aria-label="Abgehakte Artikel">
          <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink-muted">
            Abgehakt
            <span className="font-normal">({visibleCheckedItems.length})</span>
          </h2>
          <ul className="mt-2 grid grid-cols-4 gap-2">
            {visibleCheckedItems.map((item) => (
              <ListTile
                key={item.itemId}
                itemId={item.itemId}
                name={item.name}
                qtyAmount={toBuyQuantity(item.qty, item.atHome).amount}
                qtyUnit={toBuyQuantity(item.qty, item.atHome).unit}
                categoryId={item.categoryId}
                note={item.note}
                symbol={item.symbol}
                watermarkStyle={watermarkStyle}
                onTapCheck={false}
                onCheck={(itemId) => void undoCheckItem(itemId)}
                onOpenDetail={(itemId) => void openDetail(itemId)}
                onOpenMenu={(itemId) => setMenuItemId(itemId)}
                checked
              />
            ))}
          </ul>
        </section>
      ) : null}

      {undoItemId !== null ? (
        <div
          className="animate-check fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-xl items-center justify-between rounded-xl border border-warn bg-card px-4 py-3 font-semibold shadow-lg"
          role="status"
        >
          <span>Abgehakt.</span>
          <button type="button" className="btn btn-secondary min-h-10 px-3 text-sm" onClick={handleUndo}>Rückgängig</button>
        </div>
      ) : null}

      {menuItem !== undefined ? (
        <ItemMenu
          itemName={menuItem.name}
          checked={menuItem.done}
          onSelect={handleMenuSelect}
          onClose={() => setMenuItemId(null)}
        />
      ) : null}

      {emojiPickerItemId !== null && state.items[emojiPickerItemId] !== undefined ? (
        <EmojiPickerView
          current={state.items[emojiPickerItemId]?.symbol?.emoji ?? null}
          onPick={(emoji) => {
            const item = state.items[emojiPickerItemId]
            if (item !== undefined) {
              void updateItemDetails(emojiPickerItemId, { symbol: { kind: 'emoji', emoji } })
              rememberEmoji(item.name, emoji)
            }
            setEmojiPickerItemId(null)
          }}
          onClose={() => setEmojiPickerItemId(null)}
        />
      ) : null}
      {detailItem !== undefined ? (
        <ItemDetailView
          key={detailItem.itemId}
          item={{
            itemId: detailItem.itemId,
            name: detailItem.name,
            qty: detailItem.qty,
            atHome: detailItem.atHome,
            note: detailItem.note,
            listId: detailItem.listId,
            categoryId: detailItem.categoryId,
            done: detailItem.done,
            symbol: detailItem.symbol,
          }}
          lists={listIds.map((id) => ({ listId: id, name: state.lists[id]?.name ?? id }))}
          onUpdateDetails={(fields) => void updateItemDetails(detailItem.itemId, fields)}
          history={detailHistory}
          onClose={closeDetail}
          onCheck={() => {
            // Buying the item returns to the overview; undo stays available there for recent purchases.
            void handleCheck(detailItem.itemId)
            closeDetail()
          }}
          onUncheck={() => {
            void undoCheckItem(detailItem.itemId)
            closeDetail()
          }}
          onDelete={() => {
            void deleteItem(detailItem.itemId)
            closeDetail()
          }}
          onSetAtHome={(qty) => void setAtHome(detailItem.itemId, qty)}
        />
      ) : null}

      {groupingOpen ? (
        <GroupingView
          groupings={groupings}
          onChange={updateGroupings}
          onClose={() => setGroupingOpen(false)}
        />
      ) : null}

      {listFilterOpen ? (
        <div className="overlay items-center p-4">
          <div className="card w-full max-w-sm p-4 text-center">
            <h4 className="mb-3 text-base font-bold">Listenfilter</h4>
            <div className="mb-3 flex justify-center gap-2">
              <button type="button" className="btn btn-secondary flex-1" onClick={() => { setListSelection('all'); saveListFilter('all') }}>Alle</button>
              <button type="button" className="btn btn-secondary flex-1" onClick={() => { setListSelection('none'); saveListFilter('none') }}>Keine</button>
            </div>
            {listIds.length === 0 ? (
              <p className="my-2 text-sm text-ink-muted">Keine Listen vorhanden.</p>
            ) : (
              <div className="text-left">
                {listIds.map((listId) => (
                  <div key={listId} className="flex items-center gap-1 py-1.5">
                    <label className="flex min-w-0 flex-1 items-center gap-2">
                      <input
                        type="checkbox"
                        className="size-5 accent-primary"
                        checked={visibleListIds([listId], listSelection).length > 0}
                        onChange={() => handleListToggle(listId)}
                      />
                      <InlineEditableName
                        raw={state.lists[listId]?.name ?? listId}
                        editing={renamingListId === listId}
                        canEdit
                        onEdit={() => setRenamingListId(listId)}
                        onSave={(name) => {
                          void renameList(listId, name)
                          setRenamingListId(null)
                        }}
                        onCancel={() => setRenamingListId(null)}
                        className="min-w-0 flex-1 truncate"
                      />
                    </label>
                    {renamingListId !== listId ? (
                      <button
                        type="button"
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-sm text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
                        aria-label="Liste umbenennen"
                        title="Liste umbenennen"
                        onClick={() => setRenamingListId(listId)}
                      >
                        ✏️
                      </button>
                    ) : null}
                    {listId !== DEFAULT_LIST_ID && renamingListId !== listId ? (
                      <button
                        type="button"
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-sm text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
                        aria-label={`Liste löschen (Artikel wandern in die Standardliste)`}
                        title="Liste löschen"
                        onClick={() => void deleteList(listId)}
                      >
                        🗑️
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
            <input
              type="text"
              className="field mt-2"
              value={newListName}
              onChange={(event) => setNewListName(event.target.value)}
              placeholder="Neue Liste"
            />
            <button type="button" className="btn btn-primary mt-2 w-full" onClick={() => void handleCreateList()}>Neue Liste anlegen</button>
            <button type="button" className="btn btn-secondary mt-1 w-full" onClick={() => setListFilterOpen(false)}>Schließen</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
