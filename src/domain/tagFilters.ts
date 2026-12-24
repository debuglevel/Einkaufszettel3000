

/** Cross‑cutting tags from SPEC §8.6. */
export const CROSS_TAGS: readonly string[] = ['Kühltheke', 'Tiefkühl']

/** Category ids that carry the Kühltheke tag. */
export const KUHLTHEKE_CATEGORIES: readonly string[] = ['fisch']

/** Category ids that carry the Tiefkühl tag. */
export const TIEFKUEHL_CATEGORIES: readonly string[] = ['tiefkuehl']

/** Whether a category carries the given cross‑tag. */
export function hasCrossTag(categoryId: string, tag: string): boolean {
  if (tag === 'Kühltheke') return categoryId === 'fisch'
  if (tag === 'Tiefkühl') return categoryId === 'tiefkuehl'
  return false
}

/** Check if any of the given tags match the item's category.
 *  Returns the matched tag name or null.
 */
export function findCrossTag(categoryId: string, tags: readonly string[]): string | null {
  for (const tag of tags) {
    if (hasCrossTag(categoryId, tag)) return tag
  }
  return null
}

/** Tag filter for the overview.
 *  `allowed` is typically `['Kühltheke', 'Tiefkühl']` — only items whose category
 *  carries *any* of the allowed tags are shown when the corresponding chip is active.
 */
export function tagFilter(
  categoryId: string,
  allowed: readonly string[] = CROSS_TAGS,
): boolean {
  return allowed.some((tag) => hasCrossTag(categoryId, tag))
}