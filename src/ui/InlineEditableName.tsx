import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'

/**
 * In-place name editor (user feedback): the name itself becomes the input
 * (Enter or blur saves, Escape cancels) instead of a separate text row.
 * Shared by member/device rows (Gruppe) and list rows (Listenfilter).
 */
export default function InlineEditableName(props: {
  /** The stored name; null when not set yet. */
  raw: string | null
  /** Shown instead of the name when it is not set (non-editing state only). */
  fallback?: string
  /** Formats the non-editing display (e.g. quoted device names). */
  formatValue?: (name: string) => string
  editing: boolean
  canEdit: boolean
  onEdit(): void
  onSave(name: string): void
  onCancel(): void
  className?: string
}): ReactElement {
  const [draft, setDraft] = useState(props.raw ?? '')
  useEffect(() => {
    if (props.editing) setDraft(props.raw ?? '')
  }, [props.editing, props.raw])

  if (!props.editing) {
    const display = props.raw === null
      ? (props.fallback ?? '')
      : (props.formatValue !== undefined ? props.formatValue(props.raw) : props.raw)
    return <span className={props.className}>{display}</span>
  }
  return (
    <input
      className="w-36 rounded-lg border-b-2 border-primary bg-transparent px-1 font-medium text-ink outline-none"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') props.onSave(draft)
        if (event.key === 'Escape') props.onCancel()
      }}
      onBlur={() => props.onSave(draft)}
      aria-label="Neuer Name"
      placeholder="Name"
      autoFocus
    />
  )
}
