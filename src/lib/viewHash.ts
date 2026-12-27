/**
 * Reload-safe view navigation (user feedback): the URL hash encodes the
 * active view (`#/chat`, `#/liste`, …) so a reload or a shared link reopens
 * the same view. Join links (`#/join/<payload>`) are handled separately and
 * never match.
 */

/** Extracts a valid view id from a `#/<id>` hash; null for other or missing hashes. */
export function readViewHash(hash: string, validViewIds: readonly string[]): string | null {
  const match = /^#\/([a-z-]+)$/.exec(hash)
  const id = match?.[1] ?? null
  return id !== null && validViewIds.includes(id) ? id : null
}
