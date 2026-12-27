import { z } from 'zod'
import type { ListSelection } from '../domain/listFilter'
import { listSelectionToString, parseListSelection } from '../domain/listFilter'

/** Tap behaviour setting (SPEC §8.4): `check` = single tap abhaken, `details` = single tap opens Details. */
export type TapBehaviour = 'check' | 'details'

export type SettingsEvent = 'settings-changed'

/** Channel-prefixed localStorage key (preview safety, AGENTS.md). */
export function tapBehaviourKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.tapBehaviour`
}

/** List filter selection key for SPEC §8.2 (local only). */
export function listFilterKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.listFilter`
}

/** Last used list for new items (SPEC §8.2, local only). */
export function targetListKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.targetList`
}

/** Load the tap behaviour; defaults to 'details' (user feedback). */
export function loadTapBehaviour(): TapBehaviour {
  try {
    const stored = localStorage.getItem(tapBehaviourKey())
    if (stored === 'check' || stored === 'details') {
      return stored
    }
  } catch {
    // localStorage may be unavailable
  }
  return 'details'
}

/** Save the tap behaviour and notify listeners. */
export function saveTapBehaviour(behaviour: TapBehaviour): void {
  try {
    localStorage.setItem(tapBehaviourKey(), behaviour)
    window.dispatchEvent(new CustomEvent('settings-changed', { detail: { behaviour } }))
  } catch {
    // ignore storage errors
  }
}

/** Load the list filter selection; defaults to "all". */
export function loadListFilter(allListIds: readonly string[]): ListSelection {
  try {
    const stored = localStorage.getItem(listFilterKey())
    if (stored !== null) {
      return parseListSelection(stored, allListIds)
    }
  } catch {
    // localStorage may be unavailable
  }
  return 'all'
}

/** Persist the current list filter selection in localStorage. */
export function saveListFilter(selection: ListSelection): void {
  try {
    localStorage.setItem(listFilterKey(), listSelectionToString(selection))
  } catch {
    // ignore storage errors
  }
}

/** Last-active-tab key (user feedback: a reload stays on the same tab). */
export function tabKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.tab`
}

/** The last active tab so a reload stays on the same tab (user feedback). */
export function loadLastTab(validTabs: readonly string[]): string | null {
  try {
    const stored = localStorage.getItem(tabKey())
    if (stored !== null && validTabs.includes(stored)) {
      return stored
    }
  } catch {
    // localStorage may be unavailable in private mode
  }
  return null
}

export function saveLastTab(tab: string): void {
  try {
    localStorage.setItem(tabKey(), tab)
  } catch {
    // localStorage may be unavailable in private mode
  }
}

/** Grouping configuration (user feedback): which groupings exist and in which order they apply. */
export type GroupingKind = 'list' | 'category'

export interface GroupingSetting {
  kind: GroupingKind
  enabled: boolean
}

/** Both groupings, disabled by default, in their default order. */
export const DEFAULT_GROUPING: readonly GroupingSetting[] = [
  { kind: 'list', enabled: false },
  { kind: 'category', enabled: false },
]

/** Grouping configuration key (local only). */
export function groupingKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.grouping`
}

const groupingSchema = z.array(
  z.object({ kind: z.enum(['list', 'category']), enabled: z.boolean() }),
)

/** Normalises a parsed list: known kinds only, each kind exactly once, missing kinds appended disabled. */
function normaliseGrouping(value: unknown): GroupingSetting[] {
  const result = groupingSchema.safeParse(value)
  const stored = result.success ? result.data : []
  const normalized: GroupingSetting[] = []
  for (const kind of ['list', 'category'] as const) {
    const entry = stored.find((setting) => setting.kind === kind)
    normalized.push({ kind, enabled: entry?.enabled ?? false })
  }
  // The stored order wins (reordered by the user); unknown entries are dropped.
  const ordered: GroupingSetting[] = []
  for (const entry of stored) {
    const match = normalized.find((setting) => setting.kind === entry.kind)
    if (match !== undefined && !ordered.includes(match)) {
      ordered.push(match)
    }
  }
  for (const setting of normalized) {
    if (!ordered.includes(setting)) {
      ordered.push(setting)
    }
  }
  return ordered
}

/** Load the grouping configuration; invalid data falls back to the default. */
export function loadGrouping(): GroupingSetting[] {
  try {
    const stored = localStorage.getItem(groupingKey())
    if (stored !== null) {
      return normaliseGrouping(JSON.parse(stored))
    }
  } catch {
    // localStorage may be unavailable or the stored value malformed
  }
  return [...DEFAULT_GROUPING]
}

/** Persist the grouping configuration. */
export function saveGrouping(groupings: readonly GroupingSetting[]): void {
  try {
    localStorage.setItem(groupingKey(), JSON.stringify(groupings))
  } catch {
    // ignore storage errors
  }
}

/** Tile watermark style for item symbols (user feedback). */
export type EmojiWatermarkStyle = 'muted' | 'monochrome' | 'desaturated' | 'color'

/** Watermark style key (local only). */
export function emojiWatermarkStyleKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.emojiWatermarkStyle`
}

const watermarkStyleSchema = z.enum(['muted', 'monochrome', 'desaturated', 'color'])

/** Load the watermark style; defaults to „muted“. */
export function loadEmojiWatermarkStyle(): EmojiWatermarkStyle {
  try {
    const stored = localStorage.getItem(emojiWatermarkStyleKey())
    if (stored !== null) {
      const parsed = watermarkStyleSchema.safeParse(stored)
      if (parsed.success) {
        return parsed.data
      }
    }
  } catch {
    // localStorage may be unavailable
  }
  return 'muted'
}

/** Save the watermark style and notify listeners. */
export function saveEmojiWatermarkStyle(style: EmojiWatermarkStyle): void {
  try {
    localStorage.setItem(emojiWatermarkStyleKey(), style)
    window.dispatchEvent(new CustomEvent('settings-changed', { detail: { watermarkStyle: style } }))
  } catch {
    // ignore storage errors
  }
}
