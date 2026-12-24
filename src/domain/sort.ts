/** Sort modes for the item overview (SPEC §8.4). */
export type SortMode = 'category' | 'A-Z' | 'recently-added' | 'manual'

/** Minimal shape required for sorting; extra fields are preserved. */
export interface SortableItem {
  itemId: string
  name: string
  categoryId: string
  done: boolean
  createdHlc: string
  lastHlc?: string
}

/** Sort items by the given mode.
 *  - `category`   — by categoryId ascending, then name (A–Z within a category).
 *  - `A-Z`        — by name alphabetically (case‑insensitive).
 *  - `recently-added` — newest first (lastHlc, then createdHlc).
 *  - `manual`     — keep the given order.
 */
export function sortItems<T extends SortableItem>(items: T[], mode: SortMode = 'category'): T[] {
  const sorted = [...items]

  switch (mode) {
    case 'category': {
      sorted.sort((a, b) => {
        if (a.categoryId !== b.categoryId) return a.categoryId.localeCompare(b.categoryId)
        return a.name.localeCompare(b.name)
      })
      break
    }
    case 'A-Z': {
      sorted.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      break
    }
    case 'recently-added': {
      sorted.sort((a, b) => {
        const lastA = a.lastHlc ?? a.createdHlc
        const lastB = b.lastHlc ?? b.createdHlc
        // newer first: larger HLC first
        if (lastA !== lastB) return lastB.localeCompare(lastA)
        return a.itemId.localeCompare(b.itemId)
      })
      break
    }
    case 'manual':
    default:
      break
  }

  return sorted
}