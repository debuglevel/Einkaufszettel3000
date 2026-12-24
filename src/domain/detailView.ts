import type { ItemState } from './fold'
import type { Quantity } from './types'
import type { ItemHistoryEntry } from './itemHistory'
import { toBuyQuantity } from './quantity'

/** View model for the detail view of an item (SPEC §8.5). */
export interface DetailView {
  itemId: string
  name: string
  qty: Quantity
  atHome: Quantity | null
  toBuy: Quantity
  note: string | null
  listId: string
  categoryId: string
  history: ItemHistoryEntry[]
}

/** Build the detail view for an item, given its state and its history. */
export function buildDetailView(
  item: ItemState,
  history: readonly ItemHistoryEntry[],
): DetailView {
  return {
    itemId: item.itemId,
    name: item.name,
    qty: item.qty,
    atHome: item.atHome,
    toBuy: toBuyQuantity(item.qty, item.atHome),
    note: item.note,
    listId: item.listId,
    categoryId: item.categoryId,
    history: [...history],
  }
}