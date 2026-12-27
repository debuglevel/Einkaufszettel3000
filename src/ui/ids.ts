/** Shortened id for display: 4 characters, no ellipsis (same style as device keys). */
export function shortId(id: string | null): string {
  return id === null ? 'unbekannt' : id.slice(0, 4)
}
