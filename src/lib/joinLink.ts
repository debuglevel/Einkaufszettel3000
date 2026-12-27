/**
 * Join-link helpers (user feedback: the QR code encodes the full invite URL).
 * The join payload travels in the URL hash: `#/join/<payload>`.
 */

const JOIN_HASH_PATTERN = /^#\/join\/(.*)$/

/** Extract the encoded join payload from `#/join/<payload>` (null = no join link). */
export function readJoinFragment(hash: string): string | null {
  const match = hash.match(JOIN_HASH_PATTERN)
  return match === null ? null : match[1]
}

/**
 * Extracts the join payload from scanned or pasted text: a full invite URL
 * (`https://host/#/join/<payload>`) or the bare payload itself. Returns null
 * when the text does not look like an invite.
 */
export function joinFragmentFromText(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const hashIndex = trimmed.indexOf('#')
  if (hashIndex >= 0) {
    const fromHash = readJoinFragment(trimmed.slice(hashIndex))
    if (fromHash !== null && fromHash !== '') return fromHash
    return null
  }
  // A bare payload: no whitespace, long enough to not be an accidental word.
  if (!/\s/.test(trimmed) && trimmed.length >= 8) return trimmed
  return null
}
