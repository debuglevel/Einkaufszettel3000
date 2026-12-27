import { useState } from 'react'
import type { ReactElement } from 'react'
import { extractEmoji } from '../../domain/itemEmoji'

export interface EmojiPickerViewProps {
  /** The currently set emoji (highlighted in the grid), or null. */
  current: string | null
  onPick(emoji: string): void
  onClose(): void
}

/** Curated emoji set for manual symbol choice (grocery, household, drugstore, drinks). */
const EMOJI_CHOICES: readonly string[] = [
  '\u{1F95B}', '\u{1F9C8}', '\u{1F35E}', '\u{1F9C0}', '\u{1F95A}', '\u{1F373}', '\u{1F952}', '\u{1F968}',
  '\u{1F956}', '\u{1F950}', '\u{1F355}', '\u{1F354}', '\u{1F35D}', '\u{1F35A}', '\u{1F35C}', '\u{1F35F}',
  '\u{1F32D}', '\u{1F959}', '\u{1F32E}', '\u{1F363}', '\u{1F366}', '\u{1F370}', '\u{1F95E}', '\u{1F36B}',
  '\u{1F36C}', '\u{1F36D}', '\u{1F36E}', '\u{1F37F}', '\u{1F34E}', '\u{1F34A}', '\u{1F34B}', '\u{1F34C}',
  '\u{1F34D}', '\u{1F349}', '\u{1F347}', '\u{1F352}', '\u{1F353}', '\u{1FAD0}', '\u{1F95D}', '\u{1FAD1}',
  '\u{1F345}', '\u{1F952}', '\u{1F957}', '\u{1F966}', '\u{1F965}', '\u{1F346}', '\u{1F951}', '\u{1F336}',
  '\u{1F955}', '\u{1F954}', '\u{1F9C4}', '\u{1F330}', '\u{1FAD0}', '\u{1F341}', '\u{1F96C}', '\u{1FAD3}',
  '\u{1F9C6}', '\u{1F356}', '\u{1F357}', '\u{1F421}', '\u{1F364}', '\u{1F99B}', '\u{1F9C7}', '\u{1F9CB}',
  '\u{1FAD6}', '\u{1F9C2}', '\u{2615}', '\u{1F375}', '\u{1F9C3}', '\u{1F942}', '\u{1F37A}', '\u{1F377}',
  '\u{1F37E}', '\u{1F9C9}', '\u{1F964}', '\u{1F9CA}', '\u{1F9FB}', '\u{1F9FC}', '\u{1F9F4}', '\u{1F9EA}',
  '\u{1F9EF}', '\u{1F9F2}', '\u{1F4A1}', '\u{1F4C4}', '\u{1F9F7}', '\u{1F9F9}', '\u{1F484}', '\u{1F9F4}',
  '\u{1F48A}', '\u{1F912}', '\u{1F576}', '\u{1FA91}', '\u{1F476}', '\u{1F408}', '\u{1F415}', '\u{1F968}',
]

/** Emoji picker overlay for the item symbol (user feedback). */
export default function EmojiPickerView(props: EmojiPickerViewProps): ReactElement {
  const [draft, setDraft] = useState('')

  /** Accepts the first emoji found in the free-text field (OS palette route). */
  const acceptDraft = (): void => {
    const emoji = extractEmoji(draft)
    if (emoji !== null) {
      props.onPick(emoji)
      setDraft('')
    }
  }

  return (
    <div className="overlay items-end sm:items-center p-4" role="dialog" aria-label="Symbol wählen">
      <div className="mx-auto mb-auto mt-auto w-full max-w-md rounded-3xl bg-card p-4 shadow-xl">
        <header className="mb-3 flex items-center justify-between">
          <h4 className="text-base font-bold">Symbol wählen</h4>
          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-full text-lg transition-colors hover:bg-primary-soft"
            onClick={props.onClose}
            aria-label="Symbolauswahl schließen"
          >✕</button>
        </header>
        <div>
          <input
            className="field w-full"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              const emoji = extractEmoji(event.target.value)
              if (emoji !== null) {
                props.onPick(emoji)
                setDraft('')
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                acceptDraft()
              }
            }}
            placeholder="Eigenes Symbol tippen oder einfügen"
            aria-label="Eigenes Symbol tippen oder einfügen"
          />
          <p className="mt-1 text-xs text-ink-muted">
            Handy: Emoji-Tastatur · Windows: Win + . · Mac: Ctrl+Cmd+Leertaste
          </p>
        </div>
        <ul className="mt-2 grid max-h-80 grid-cols-8 gap-1 overflow-y-auto">
          {EMOJI_CHOICES.map((emoji, index) => (
            <li key={`${emoji}-${index}`}>
              <button
                type="button"
                className={`flex size-10 items-center justify-center rounded-xl text-2xl transition-colors hover:bg-primary-soft ${props.current === emoji ? 'bg-primary-soft ring-2 ring-primary' : ''}`}
                aria-label={`Symbol ${emoji}`}
                onClick={() => props.onPick(emoji)}
              >
                {emoji}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-secondary mt-3 w-full" onClick={props.onClose}>Schließen</button>
      </div>
    </div>
  )
}
