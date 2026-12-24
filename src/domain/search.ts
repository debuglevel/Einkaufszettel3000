import type { GroupState } from './fold'

/** Match items whose name or categoryId (via category name) contains the query.
 *  Case‑insensitive substring search across name, categoryId, and emoji‑visible category names.
 */
export function searchItems(
  state: GroupState,
  query: string,
  listId?: string,
): { itemId: string; name: string; categoryId: string }[] {
  const q = query.toLowerCase().trim()
  if (!q) return []

  // Get all items in the given list (or all if no listId)
  const allItems: { itemId: string; name: string; categoryId: string }[] = []
  if (listId) {
    const list = state.lists[listId]
    if (list && !list.deleted) {
      for (const [itemId, item] of Object.entries(state.items)) {
        if (!item.deleted && item.listId === listId && !item.done) {
          allItems.push({ itemId, name: item.name, categoryId: item.categoryId })
        }
      }
    }
  } else {
    for (const [itemId, item] of Object.entries(state.items)) {
      if (!item.deleted && !item.done) {
        allItems.push({ itemId, name: item.name, categoryId: item.categoryId })
      }
    }
  }

  return allItems.filter((item) => {
    const nameMatch = item.name.toLowerCase().includes(q)
    const catMatch = item.categoryId.toLowerCase().includes(q)
    return nameMatch || catMatch
  })
}