import { compareHlc } from './hlc'
import type { GroupState, ItemState, ListState } from './fold'

/** The visible list, or null when it does not exist or is deleted. */
export function selectList(state: GroupState, listId: string): ListState | null {
  const list = state.lists[listId]
  return list !== undefined && !list.deleted ? list : null
}

/** Tiles of a list (SPEC §8.4): open, not done, not deleted, in creation order. */
export function selectOpenItems(state: GroupState, listId: string): ItemState[] {
  return Object.values(state.items)
    .filter((item) => item.listId === listId && !item.deleted && !item.done)
    .sort((left, right) => compareHlc(left.createdHlc, right.createdHlc) || left.itemId.localeCompare(right.itemId))
}

/** Items that were recently checked but are not deleted (collapsed "Zuletzt abgehakt" section). */
export function selectRecentlyCheckedItems(state: GroupState, listId: string): ItemState[] {
  return Object.values(state.items)
    .filter((item) => item.listId === listId && !item.deleted && item.done)
    .sort((left, right) => compareHlc(left.doneHlc ?? left.lastHlc, right.doneHlc ?? right.lastHlc) || left.itemId.localeCompare(right.itemId))
}

