import { useState } from 'react'
import type { ReactElement } from 'react'
import { UNITS } from '../../domain/types'
import type { Quantity, Unit } from '../../domain/types'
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
  }
  history: readonly ItemHistoryEntry[]
  onClose(): void
  onCheck(): void
  onSetAtHome(qty: Quantity): void
}

/** Detail view for an item (SPEC §8.5): name, quantity, unit, "Noch zuhause",
 *  note, list, category, "Gekauft" button and a collapsed "Verlauf" section. */
export default function ItemDetailView(props: ItemDetailViewProps): ReactElement {
  const { item, history, onClose, onCheck, onSetAtHome } = props
  const [atHomeAmount, setAtHomeAmount] = useState<number>(item.atHome?.amount ?? 0)
  const [atHomeUnit, setAtHomeUnit] = useState<Unit>(item.atHome?.unit ?? item.qty.unit)
  const toBuy = toBuyQuantity(item.qty, item.atHome)

  const handleSaveAtHome = () => {
    onSetAtHome({ amount: atHomeAmount, unit: atHomeUnit })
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
          <div className="flex items-baseline justify-between gap-4 py-2 first:pt-0">
            <dt className="font-semibold">Menge</dt>
            <dd>{item.qty.amount} {item.qty.unit}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="font-semibold">Zu kaufen</dt>
            <dd>
              {toBuy.amount} {toBuy.unit}
              {toBuy.amount === 0 ? ' (genug zuhause)' : ''}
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
                aria-label="Noch zuhause: Menge"
              />
              <select
                className="field w-auto"
                value={atHomeUnit}
                onChange={(event) => setAtHomeUnit(event.target.value as Unit)}
                aria-label="Noch zuhause: Einheit"
              >
                {UNITS.map((unit) => (
                  <option key={unit} value={unit}>{unit}</option>
                ))}
              </select>
              <button type="button" className="btn btn-soft" onClick={handleSaveAtHome}>Speichern</button>
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="font-semibold">Notiz</dt>
            <dd>{item.note ?? '–'}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="font-semibold">Liste</dt>
            <dd>{item.listId}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2 last:pb-0">
            <dt className="font-semibold">Kategorie</dt>
            <dd>{item.categoryId}</dd>
          </div>
        </dl>

        <button type="button" className="btn btn-primary mt-6 w-full" onClick={onCheck}>Gekauft</button>

        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Verlauf</summary>
          <ul className="ml-4 mt-2 list-disc text-sm text-ink-muted">
            {history.map((entry) => (
              <li key={entry.time}>{entry.action}</li>
            ))}
          </ul>
        </details>
      </div>
    </section>
  )
}
