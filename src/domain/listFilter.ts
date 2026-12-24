/** Per-device list filter (SPEC §8.2): "Alle" / "Keine" / individual lists.
 *  The selection is stored per device and channel so previews never touch live data. */
export type ListSelection = 'all' | 'none' | readonly string[]

/** List ids that are visible for the given selection. */
export function visibleListIds(listIds: readonly string[], selection: ListSelection): string[] {
  if (selection === 'all') {
    return listIds.slice()
  }
  if (selection === 'none') {
    return []
  }
  const selected = new Set(selection)
  return listIds.filter((id) => selected.has(id))
}

/** Toggle a single list in the selection; returns 'none' when empty and 'all' only
 *  when all lists are selected again (kept minimal – callers may set 'all' directly). */
export function toggleListId(
  selection: ListSelection,
  listId: string,
  allListIds: readonly string[],
): ListSelection {
  if (selection === 'none') {
    return [listId]
  }
  if (selection === 'all') {
    const ids = allListIds.filter((id) => id !== listId)
    return ids.length > 0 ? ids : 'none'
  }
  const ids = new Set(selection)
  if (ids.has(listId)) {
    ids.delete(listId)
  } else {
    ids.add(listId)
  }
  return ids.size > 0 ? [...ids] : 'none'
}

export function listSelectionToString(selection: ListSelection): string {
  if (selection === 'all') {
    return 'all'
  }
  if (selection === 'none') {
    return 'none'
  }
  return [...selection].join(',')
}

export function parseListSelection(
  stored: string | null,
  allListIds: readonly string[],
): ListSelection {
  if (!stored || stored === 'all') {
    return 'all'
  }
  if (stored === 'none') {
    return 'none'
  }
  const ids = stored.split(',').filter((id) => allListIds.includes(id))
  return ids.length > 0 ? ids : 'all'
}