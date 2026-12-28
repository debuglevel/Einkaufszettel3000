import type { ReactElement } from 'react'
import type { GroupingSetting } from '../../lib/settings'

export interface GroupingViewProps {
  /** The configured groupings in their current order. */
  groupings: readonly GroupingSetting[]
  /** Replaces the configuration (enable/disable and reordering). */
  onChange(groupings: GroupingSetting[]): void
  onClose(): void
}

const GROUPING_LABELS: Record<GroupingSetting['kind'], string> = {
  list: 'Nach Liste',
  category: 'Nach Kategorie',
}

/** Full-screen configuration view for the list groupings (user feedback). */
export default function GroupingView(props: GroupingViewProps): ReactElement {
  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset
    if (target < 0 || target >= props.groupings.length) return
    const next = [...props.groupings]
    const [entry] = next.splice(index, 1)
    if (entry === undefined) return
    next.splice(target, 0, entry)
    props.onChange(next)
  }

  return (
    <section className="fixed inset-0 z-50 overflow-y-auto bg-canvas" aria-label="Gruppierung konfigurieren">
      <div className="mx-auto w-full max-w-2xl p-3 sm:p-4">
        <header className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">Gruppierung</h2>
          <button
            type="button"
            className="inline-flex size-12 items-center justify-center rounded-full text-xl transition-colors hover:bg-primary-soft"
            onClick={props.onClose}
            aria-label="Gruppierung schließen"
          >✕</button>
        </header>

        <p className="mb-3 text-sm text-ink-muted">
          Lege fest, wie die Liste gruppiert wird – aktivieren, deaktivieren und die Reihenfolge bestimmen.
        </p>

        <ul className="card divide-y divide-line p-2">
          {props.groupings.map((grouping, index) => (
            <li key={grouping.kind} className="flex items-center gap-2 py-2">
              <label className="flex min-w-0 flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={grouping.enabled}
                  onChange={(event) => {
                    const next = props.groupings.map((entry) =>
                      entry.kind === grouping.kind ? { kind: entry.kind, enabled: event.target.checked } : entry,
                    )
                    props.onChange(next)
                  }}
                />
                <span className="truncate font-medium">{GROUPING_LABELS[grouping.kind]}</span>
              </label>
              <button
                type="button"
                className="inline-flex size-10 items-center justify-center rounded-lg text-lg text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink disabled:opacity-30"
                disabled={index === 0}
                aria-label={`${GROUPING_LABELS[grouping.kind]} nach oben`}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="inline-flex size-10 items-center justify-center rounded-lg text-lg text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink disabled:opacity-30"
                disabled={index === props.groupings.length - 1}
                aria-label={`${GROUPING_LABELS[grouping.kind]} nach unten`}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
