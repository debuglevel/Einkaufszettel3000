import { useState } from 'react'
import type { ReactElement } from 'react'
import { UNITS, unitDisplay } from '../../domain/types'
import type { Quantity, Unit } from '../../domain/types'
import { CATEGORIES } from '../../domain/categories'
import type { ItemHistoryEntry } from '../../domain/itemHistory'
import { toBuyQuantity } from '../../domain/quantity'

export interface ItemDetailViewProps {
  item: {
    itemId: string
    name: string
    qty: Quantity
    atHome: Quantity | null
    note: string | null
    listId: string
    categoryId: string
    /** Whether the item is already bought („abgehakt“). */
    done: boolean
  }
  /** Selectable lists for the „Liste“ editor (SPEC §8.5, user feedback). */
  lists: { listId: string; name: string }[]
  history: readonly ItemHistoryEntry[]
  onClose(): void
  onCheck(): void
  /** Re-activates a checked item (user feedback). */
  onUncheck(): void
  /** Deletes the item from the detail view (user feedback). */
  onDelete(): void
  onSetAtHome(qty: Quantity): void
  onUpdateDetails(fields: { name?: string; qty?: Quantity; note?: string; categoryId?: string; listId?: string }): void
}

const ACTION_LABELS: Record<ItemHistoryEntry['action'], string> = {
  create: 'Erstellt',
  check: 'Gekauft',
  uncheck: 'Zurückgeholt',
  update: 'Geändert',
  delete: 'Gelöscht',
  restore: 'Wiederhergestellt',
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  qty: 'Menge',
  atHome: 'Zuhause',
  note: 'Notiz',
  categoryId: 'Kategorie',
  listId: 'Liste',
}

/** “Anna (Smartphone)”, device name only, or the short device id as last resort. */
function whoLabel(entry: ItemHistoryEntry): string {
  if (entry.memberName !== null) {
    return entry.deviceName !== null && entry.deviceName !== entry.memberName
      ? `${entry.memberName} (${entry.deviceName})`
      : entry.memberName
  }
  return entry.deviceName ?? entry.devicePub.slice(0, 4)
}

/** Human summary of what changed (quantity, note, which fields). */
function entryDetail(entry: ItemHistoryEntry): string | null {
  const parts: string[] = []
  if (entry.qty !== null) {
    parts.push(`Menge ${entry.qty.amount} ${unitDisplay(entry.qty.unit)}`)
  }
  if (entry.note !== null) {
    parts.push(`Notiz „${entry.note}“`)
  }
  for (const field of entry.changedFields) {
    const label = FIELD_LABELS[field]
    if (label !== undefined && !parts.some((part) => part.startsWith(label))) {
      parts.push(label)
    }
  }
  return parts.length === 0 ? null : parts.join(', ')
}

/** Detail view for an item (SPEC §8.5) with editable Menge, Notiz, Kategorie and Liste. */
export default function ItemDetailView(props: ItemDetailViewProps): ReactElement {
  const { item, history, onClose, onCheck, onUncheck, onDelete, onSetAtHome, onUpdateDetails, lists } = props
  const [qtyAmount, setQtyAmount] = useState<number>(item.qty.amount)
  const [qtyUnit, setQtyUnit] = useState<Unit>(item.qty.unit)
  const [atHomeAmount, setAtHomeAmount] = useState<number>(item.atHome?.amount ?? 0)
  const [atHomeUnit, setAtHomeUnit] = useState<Unit>(item.atHome?.unit ?? item.qty.unit)
  const [note, setNote] = useState<string>(item.note ?? '')
  const [categoryId, setCategoryId] = useState<string>(item.categoryId)
  const [listId, setListId] = useState<string>(item.listId)
  const toBuy = toBuyQuantity(item.qty, item.atHome)

  // Everything saves on change (user feedback): selects save immediately, number
  // and text fields commit on blur/Enter (no op spam per keystroke).
  const commitQty = (): void => {
    if (!Number.isFinite(qtyAmount) || qtyAmount < 0) {
      setQtyAmount(item.qty.amount)
      return
    }
    if (qtyAmount !== item.qty.amount || qtyUnit !== item.qty.unit) {
      onUpdateDetails({ qty: { amount: qtyAmount, unit: qtyUnit } })
    }
  }
  const commitAtHome = (): void => {
    const storedAmount = item.atHome?.amount ?? 0
    const storedUnit = item.atHome?.unit ?? item.qty.unit
    if (!Number.isFinite(atHomeAmount) || atHomeAmount < 0) {
      setAtHomeAmount(storedAmount)
      return
    }
    if (atHomeAmount !== storedAmount || atHomeUnit !== storedUnit) {
      onSetAtHome({ amount: atHomeAmount, unit: atHomeUnit })
    }
  }
  const commitNote = (): void => {
    if (note !== (item.note ?? '')) {
      onUpdateDetails({ note })
    }
  }
  const commitOnEnter = (commit: () => void) => (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.currentTarget.blur()
    }
    commit()
  }

  return (
    <section className="fixed inset-0 z-50 overflow-y-auto bg-canvas" aria-label={`Details zu ${item.name}`}>
      <div className="mx-auto w-full max-w-2xl p-4">
        <header className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">{item.name}</h2>
          <button
            type="button"
            className="inline-flex size-12 items-center justify-center rounded-full text-xl transition-colors hover:bg-primary-soft"
            onClick={onClose}
            aria-label="Details schließen"
          >✕</button>
        </header>

        <dl className="card divide-y divide-line p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0">
            <dt className="font-semibold">Menge</dt>
            <dd className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="1"
                className="field w-20 text-center"
                value={qtyAmount}
                onChange={(event) => setQtyAmount(Number(event.target.value))}
                onBlur={commitQty}
                onKeyDown={commitOnEnter(commitQty)}
                aria-label="Menge"
              />
              <select
                className="field w-auto"
                value={qtyUnit}
                onChange={(event) => {
                  const unit = event.target.value as Unit
                  setQtyUnit(unit)
                  onUpdateDetails({ qty: { amount: qtyAmount, unit } })
                }}
                aria-label="Menge: Einheit"
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>{unitDisplay(unit)}</option>
                ))}
              </select>
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2">
            <dt className="font-semibold">Noch zuhause</dt>
            <dd className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                step="1"
                className="field w-20 text-center"
                value={atHomeAmount}
                onChange={(event) => setAtHomeAmount(Number(event.target.value))}
                onBlur={commitAtHome}
                onKeyDown={commitOnEnter(commitAtHome)}
                aria-label="Noch zuhause: Menge"
              />
              <select
                className="field w-auto"
                value={atHomeUnit}
                onChange={(event) => {
                  const unit = event.target.value as Unit
                  setAtHomeUnit(unit)
                  onSetAtHome({ amount: atHomeAmount, unit })
                }}
                aria-label="Noch zuhause: Einheit"
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>{unitDisplay(unit)}</option>
                ))}
              </select>
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="font-semibold">Zu kaufen</dt>
            <dd>
              {toBuy.amount} {unitDisplay(toBuy.unit)}
              {toBuy.amount === 0 ? ' (genug zuhause)' : ''}
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2">
            <dt className="font-semibold">Notiz</dt>
            <dd className="flex flex-1 items-center justify-end gap-2">
              <input
                className="field w-full sm:w-64"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                onBlur={commitNote}
                onKeyDown={commitOnEnter(commitNote)}
                aria-label="Notiz"
                placeholder="Notiz"
              />
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2">
            <dt className="font-semibold">Liste</dt>
            <dd className="flex items-center gap-2">
              <select
                className="field w-auto"
                value={listId}
                onChange={(event) => {
                  const nextListId = event.target.value
                  setListId(nextListId)
                  onUpdateDetails({ listId: nextListId })
                }}
                aria-label="Liste"
              >
                {lists.map((list) => (
                  <option key={list.listId} value={list.listId}>{list.name}</option>
                ))}
              </select>
            </dd>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 last:pb-0">
            <dt className="font-semibold">Kategorie</dt>
            <dd className="flex items-center gap-2">
              <select
                className="field w-auto"
                value={categoryId}
                onChange={(event) => {
                  const nextCategoryId = event.target.value
                  setCategoryId(nextCategoryId)
                  onUpdateDetails({ categoryId: nextCategoryId })
                }}
                aria-label="Kategorie"
              >
                {CATEGORIES.map((category) => (
                  <option key={category.id} value={category.id}>{category.emoji} {category.name}</option>
                ))}
              </select>
            </dd>
          </div>
        </dl>

        <div className="mt-6 flex flex-col gap-2">
          {item.done ? (
            <button type="button" className="btn btn-primary w-full" onClick={onUncheck}>Reaktivieren</button>
          ) : (
            <button type="button" className="btn btn-primary w-full" onClick={onCheck}>Gekauft</button>
          )}
          <button type="button" className="btn btn-secondary-danger w-full" onClick={onDelete}>Löschen</button>
        </div>

        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Verlauf</summary>
          <ul className="ml-4 mt-2 list-disc space-y-1 text-sm text-ink-muted">
            {history.map((entry) => {
              const detail = entryDetail(entry)
              return (
                <li key={entry.eventId}>
                  <span className="font-semibold text-ink">{ACTION_LABELS[entry.action]}</span>
                  {detail !== null ? `: ${detail}` : ''}
                  {' — '}
                  {whoLabel(entry)}, {entry.time}
                </li>
              )
            })}
          </ul>
        </details>
      </div>
    </section>
  )
}
