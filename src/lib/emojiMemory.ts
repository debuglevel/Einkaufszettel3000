/**
 * Remembers which emoji the user picked for an item name (user feedback), so
 * the next item with the same name gets the same symbol automatically.
 * Local only (channel-prefixed key), zod-validated on load.
 */
import { z } from 'zod'
import { normalizeItemName } from '../domain/itemEmoji'

/** Emoji memory key (local only). */
export function emojiMemoryKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.emojiMemory`
}

const memorySchema = z.record(z.string().min(1), z.string().min(1).max(32))

/** Maximum number of remembered names (oldest entries are dropped). */
const MEMORY_LIMIT = 300

function loadMemory(): Record<string, string> {
  try {
    const stored = localStorage.getItem(emojiMemoryKey())
    if (stored === null) return {}
    const parsed: unknown = JSON.parse(stored)
    const result = memorySchema.safeParse(parsed)
    return result.success ? result.data : {}
  } catch {
    return {}
  }
}

/** Returns the remembered emoji for a name (normalized comparison), or null. */
export function recallEmoji(name: string): string | null {
  const memory = loadMemory()
  const emoji = memory[normalizeItemName(name)]
  return emoji ?? null
}

/** Stores the user's emoji choice for a name. */
export function rememberEmoji(name: string, emoji: string): void {
  try {
    const memory = loadMemory()
    const key = normalizeItemName(name)
    if (key === '' || emoji === '') return
    const entries = Object.entries(memory).filter(([storedKey]) => storedKey !== key)
    entries.push([key, emoji])
    const trimmed = entries.slice(Math.max(0, entries.length - MEMORY_LIMIT))
    localStorage.setItem(emojiMemoryKey(), JSON.stringify(Object.fromEntries(trimmed)))
  } catch {
    // ignore storage errors
  }
}
