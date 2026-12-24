/** Tap behaviour setting (SPEC §8.4): `check` = single tap abhaken, `details` = single tap opens Details. */
export type TapBehaviour = 'check' | 'details'

export type SettingsEvent = 'settings-changed'

/** Channel-prefixed localStorage key (preview safety, AGENTS.md). */
export function tapBehaviourKey(): string {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return `einkaufszettel3000.${channel}.tapBehaviour`
}

/** Load the tap behaviour; defaults to 'check'. */
export function loadTapBehaviour(): TapBehaviour {
  try {
    const stored = localStorage.getItem(tapBehaviourKey())
    if (stored === 'check' || stored === 'details') {
      return stored
    }
  } catch {
    // localStorage may be unavailable
  }
  return 'check'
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