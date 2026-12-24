import { CATALOGUE } from './catalogue'
import type { CatalogueEntry } from './catalogue'

/** Optional purchase information for an item. */
export interface PurchaseInfo {
  /** How many times the item was purchased. */
  purchaseCount: number
  /** Epoch ms when the item was last purchased; undefined if unknown. */
  lastPurchaseAt?: number
}

/** A catalogue entry enriched with optional purchase information. */
export interface ItemWithPurchase extends CatalogueEntry {
  purchaseInfo?: PurchaseInfo
}

/** A ranked suggestion result. */
export interface Suggestion {
  /** The item that matched. */
  item: ItemWithPurchase
  /** Combined score: higher is better. */
  score: number
}

/** Match quality tiers (prefix > word start > substring > fuzzy). */
export type MatchTier = 'prefix' | 'word-start' | 'substring' | 'fuzzy'

/** Rank per tier: higher is better. */
const TIER_RANK: Record<MatchTier, number> = {
  'prefix': 3,
  'word-start': 2,
  'substring': 1,
  'fuzzy': 0,
}

/** Compute the match tier of `query` against `name` (case‑insensitive). */
export function matchTier(query: string, name: string): MatchTier {
  const q = query.toLowerCase().trim()
  const n = name.toLowerCase().trim()
  if (n.startsWith(q)) return 'prefix'
  // word‑start: the query is the start of any word of the name
  const words = n.split(/\s+/)
  if (words.some((w) => w.startsWith(q))) return 'word-start'
  if (n.includes(q)) return 'substring'
  return 'fuzzy'
}

/** Recency decay for a purchase.
 *  `halfLifeDays` controls how quickly old purchases lose weight.
 */
export function purchaseDecay(
  lastPurchaseAt?: number,
  now: number = Date.now(),
  halfLifeDays: number = 30,
): number {
  if (lastPurchaseAt == null) return 0
  const days = (now - lastPurchaseAt) / (1000 * 60 * 60 * 24)
  return Math.max(0, 1 - days / halfLifeDays)
}

/** Score one item for a query: tier rank dominates, then purchase weight. */
export function scoreItem(
  query: string,
  item: ItemWithPurchase,
  now: number = Date.now(),
): number {
  const tierScore = TIER_RANK[matchTier(query, item.name)] * 1000
  const decay = purchaseDecay(item.purchaseInfo?.lastPurchaseAt, now)
  const purchaseWeight = (item.purchaseInfo?.purchaseCount ?? 0) * decay
  return tierScore + purchaseWeight
}

/** Rank items for `query`.
 *  Sorted descending by score, ties broken by name.
 *  If `items` is empty, every built‑in `CATALOGUE` entry is returned
 *  (ranked by tier only, so catalogue acts as the fallback source).
 */
export function suggest(
  query: string,
  items: readonly ItemWithPurchase[] = [],
  now: number = Date.now(),
): Suggestion[] {
  const entries = items.length > 0
    ? [...items]
    : CATALOGUE.map((entry) => ({ ...entry }))

  return entries
    .map((item) => ({ item, score: scoreItem(query, item, now) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return a.item.name.localeCompare(b.item.name)
    })
    .map(({ item, score }) => ({ item, score }))
}