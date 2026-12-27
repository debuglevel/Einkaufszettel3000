import type { ItemState } from './fold'
import { categoryById, CATEGORIES } from './categories'

/** A node in the grouping tree: its label, emoji, items and nested subgroups. */
export interface ItemGroupNode {
  label: string
  emoji: string | null
  items: ItemState[]
  subgroups: ItemGroupNode[]
}

export type GroupingKind = 'list' | 'category'

/**
 * Groups items hierarchically by the given grouping kinds (user feedback).
 * Group order is canonical (list names alphabetically, categories in aisle
 * order), the item order inside a group is preserved from the input.
 */
export function groupItems(
  items: readonly ItemState[],
  kinds: readonly GroupingKind[],
  listName: (listId: string) => string,
): ItemGroupNode[] {
  if (kinds.length === 0 || items.length === 0) {
    return []
  }
  const [kind, ...rest] = kinds
  const groups = new Map<string, ItemState[]>()
  for (const item of items) {
    const key = kind === 'list' ? item.listId : item.categoryId
    const bucket = groups.get(key)
    if (bucket === undefined) {
      groups.set(key, [item])
    } else {
      bucket.push(item)
    }
  }
  const keys = [...groups.keys()]
  if (kind === 'list') {
    keys.sort((left, right) => listName(left).localeCompare(listName(right), 'de'))
  } else {
    keys.sort((left, right) => {
      const leftIndex = categoryOrder(left)
      const rightIndex = categoryOrder(right)
      return leftIndex - rightIndex || left.localeCompare(right)
    })
  }
  return keys.map((key) => {
    const bucketItems = groups.get(key) ?? []
    const label = kind === 'list' ? listName(key) : (categoryById(key)?.name ?? key)
    const emoji = kind === 'list' ? null : (categoryById(key)?.emoji ?? '\u{1F4E6}')
    return {
      label,
      emoji,
      items: rest.length === 0 ? bucketItems : [],
      subgroups: rest.length === 0 ? [] : groupItems(bucketItems, rest, listName),
    }
  })
}

/** Aisle order of a category id (unknown ids sort last, alphabetically). */
function categoryOrder(categoryId: string): number {
  const index = CATEGORIES.findIndex((category) => category.id === categoryId)
  return index === -1 ? Number.MAX_SAFE_INTEGER : index
}
