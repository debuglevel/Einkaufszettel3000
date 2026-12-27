/** Sort modes for the item overview (SPEC §8.4). */
export type SortMode =
  | 'category-asc'
  | 'category-desc'
  | 'list-asc'
  | 'list-desc'
  | 'name-asc'
  | 'name-desc'
  | 'newest'
  | 'oldest'
  | 'manual'

/** Minimal shape required for sorting; extra fields are preserved. */
export interface SortableItem {
  itemId: string
  name: string
  categoryId: string
  done: boolean
  createdHlc: string
  lastHlc?: string
  /** Required for the list sort modes. */
  listId?: string
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.toLowerCase().localeCompare(b.name.toLowerCase())
}

/** Sort items by the given mode.
 *  - `category-asc` / `category-desc` — by categoryId, name A–Z within a category.
 *  - `list-asc` / `list-desc` — by list name (A–Z / Z–A), name within a list.
 *  - `name-asc` / `name-desc` — by name alphabetically (case-insensitive).
 *  - `newest` — newest first (lastHlc, then createdHlc); `oldest` — reversed.
 *  - `manual` — keep the given order.
 */
export function sortItems<T extends SortableItem>(
  items: T[],
  mode: SortMode = 'category-asc',
  listName?: (listId: string) => string,
): T[] {
  const sorted = [...items]

  switch (mode) {
    case 'category-asc':
    case 'category-desc': {
      const direction = mode === 'category-desc' ? -1 : 1
      sorted.sort((a, b) => {
        if (a.categoryId !== b.categoryId) return direction * a.categoryId.localeCompare(b.categoryId)
        return byName(a, b)
      })
      break
    }
    case 'list-asc':
    case 'list-desc': {
      const direction = mode === 'list-desc' ? -1 : 1
      const nameOf = listName ?? ((listId: string) => listId)
      sorted.sort((a, b) => {
        const listA = nameOf(a.listId ?? '')
        const listB = nameOf(b.listId ?? '')
        if (listA !== listB) return direction * listA.localeCompare(listB, 'de')
        return byName(a, b)
      })
      break
    }
    case 'name-asc':
    case 'name-desc': {
      const direction = mode === 'name-desc' ? -1 : 1
      sorted.sort((a, b) => direction * byName(a, b))
      break
    }
    case 'newest':
    case 'oldest': {
      const direction = mode === 'oldest' ? -1 : 1
      sorted.sort((a, b) => {
        const lastA = a.lastHlc ?? a.createdHlc
        const lastB = b.lastHlc ?? b.createdHlc
        if (lastA !== lastB) return direction * lastB.localeCompare(lastA)
        return direction * a.itemId.localeCompare(b.itemId)
      })
      break
    }
    case 'manual':
    default:
      break
  }

  return sorted
}
