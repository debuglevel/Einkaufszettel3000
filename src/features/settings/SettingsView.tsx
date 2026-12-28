/**
 * Settings view (SPEC §8.10): appearance (System/Hell/Dunkel) first; relays,
 * TURN, log level, storage and backups follow in later work.
 */

import { useState } from 'react'
import type { ReactElement } from 'react'
import { useTheme } from '../../lib/theme-context'
import type { ThemeName } from '../../lib/theme'
import { loadEmojiWatermarkStyle, loadTapBehaviour, saveEmojiWatermarkStyle, saveTapBehaviour } from '../../lib/settings'
import type { EmojiWatermarkStyle, TapBehaviour } from '../../lib/settings'
import { WATERMARK_PREVIEW_EMOJIS, watermarkClassName } from '../../ui/emojiWatermark'

const WATERMARK_STYLES: ReadonlyArray<{ id: EmojiWatermarkStyle; label: string }> = [
  { id: 'muted', label: 'Gedeckt' },
  { id: 'monochrome', label: 'Monochrom' },
  { id: 'desaturated', label: 'Entsättigt' },
  { id: 'color', label: 'Bunt' },
]

const THEME_OPTIONS: ReadonlyArray<{ id: ThemeName; label: string; icon: string }> = [
  { id: 'system', label: 'System', icon: '🌗' },
  { id: 'light', label: 'Hell', icon: '☀️' },
  { id: 'dark', label: 'Dunkel', icon: '🌙' },
]

export default function SettingsView(): ReactElement {
  const { theme, setTheme } = useTheme()
  const [tapBehaviour, setTapBehaviour] = useState<TapBehaviour>(() => loadTapBehaviour())
  const [watermarkStyle, setWatermarkStyle] = useState<EmojiWatermarkStyle>(() => loadEmojiWatermarkStyle())

  // Other tabs listen for this event so the change applies immediately.
  const changeTapBehaviour = (next: TapBehaviour): void => {
    setTapBehaviour(next)
    saveTapBehaviour(next)
    window.dispatchEvent(new CustomEvent('settings-changed', { detail: { behaviour: next } }))
  }

  return (
    <section className="flex flex-col gap-3 sm:gap-4" aria-label="Einstellungen">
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
        <span className="text-sm font-semibold tracking-wide text-ink-muted">Symbol im Kachelhintergrund</span>
        <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Symbol-Stil wählen">
          {WATERMARK_STYLES.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`rounded-2xl border p-2 text-left transition-colors ${watermarkStyle === option.id ? 'border-primary ring-1 ring-primary' : 'border-line hover:border-ink-muted'}`}
              aria-pressed={watermarkStyle === option.id}
              onClick={() => {
                setWatermarkStyle(option.id)
                saveEmojiWatermarkStyle(option.id)
              }}
            >
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className="mt-1 flex gap-1">
                {WATERMARK_PREVIEW_EMOJIS.map((emoji) => (
                  <span
                    key={emoji}
                    aria-hidden="true"
                    className={`inline-flex size-9 items-center justify-center rounded-lg bg-canvas text-xl ${watermarkClassName(option.id)}`}
                  >
                    {emoji}
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-ink-muted">Wie der Emoji-Hintergrund auf den Kacheln aussieht.</p>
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
