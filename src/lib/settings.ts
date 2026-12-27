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
