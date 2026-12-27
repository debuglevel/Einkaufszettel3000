/**
 * Settings view (SPEC §8.10): appearance (System/Hell/Dunkel) first; relays,
 * TURN, log level, storage and backups follow in later work.
 */

import { useState } from 'react'
import type { ReactElement } from 'react'
import { useTheme } from '../../lib/theme-context'
import type { ThemeName } from '../../lib/theme'
import { loadTapBehaviour, saveTapBehaviour } from '../../lib/settings'
import type { TapBehaviour } from '../../lib/settings'

const THEME_OPTIONS: ReadonlyArray<{ id: ThemeName; label: string; icon: string }> = [
  { id: 'system', label: 'System', icon: '🌗' },
  { id: 'light', label: 'hell', icon: '☀️' },
  { id: 'dark', label: 'dunkel', icon: '🌙' },
]

export default function SettingsView(): ReactElement {
  const { theme, setTheme } = useTheme()
  const [tapBehaviour, setTapBehaviour] = useState<TapBehaviour>(() => loadTapBehaviour())

  // Other tabs listen for this event so the change applies immediately.
  const changeTapBehaviour = (next: TapBehaviour): void => {
    setTapBehaviour(next)
    saveTapBehaviour(next)
    window.dispatchEvent(new CustomEvent('settings-changed', { detail: { behaviour: next } }))
  }

  return (
    <section className="flex flex-col gap-4" aria-label="Einstellungen">
      <h2 className="text-lg font-bold">Einstellungen</h2>

      <div className="card p-4">
        <span className="text-sm font-semibold tracking-wide text-ink-muted">Verhalten</span>
        <p className="mt-1 text-sm text-ink-muted">Was passiert beim Tippen auf einen Artikel?</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Tippen-Verhalten wählen">
          {[
            { id: 'details' as const, label: 'Details öffnen' },
            { id: 'check' as const, label: 'Abhaken' },
          ].map((option) => (
            <button
              key={option.id}
              type="button"
              className={tapBehaviour === option.id ? 'chip chip-active' : 'chip'}
              aria-pressed={tapBehaviour === option.id}
              onClick={() => changeTapBehaviour(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card p-4">
        <span className="text-sm font-semibold tracking-wide text-ink-muted">Erscheinungsbild</span>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Farbschema wählen">
          {THEME_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={theme === option.id ? 'chip chip-active' : 'chip'}
              aria-pressed={theme === option.id}
              onClick={() => setTheme(option.id)}
            >
              <span aria-hidden="true" className="mr-1">{option.icon}</span>
              {option.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-muted">Bei „System“ richtet sich die App nach der Einstellung des Geräts.</p>
      </div>
    </section>
  )
}
