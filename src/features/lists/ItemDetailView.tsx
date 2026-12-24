import { useState } from 'react'
import type { ReactElement } from 'react'
import styles from './localList.module.css'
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
    <section className={styles.itemDetailView} aria-label={`Details zu ${item.name}`}>
      <header className={styles.itemDetailHeader}>
        <h2>{item.name}</h2>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Details schließen">✕</button>
      </header>

      <dl className={styles.itemDetailFacts}>
        <dt>Menge</dt>
        <dd>{item.qty.amount} {item.qty.unit}</dd>
        <dt>Zu kaufen</dt>
        <dd>
          {toBuy.amount} {toBuy.unit}
          {toBuy.amount === 0 ? ' (genug zuhause)' : ''}
        </dd>
        <dt>Noch zuhause</dt>
        <dd>
          <input
            type="number"
            min="0"
            step="1"
            value={atHomeAmount}
            onChange={(event) => setAtHomeAmount(Number(event.target.value))}
            aria-label="Noch zuhause: Menge"
          />
          <select
            value={atHomeUnit}
            onChange={(event) => setAtHomeUnit(event.target.value as Unit)}
            aria-label="Noch zuhause: Einheit"
          >
            {UNITS.map((unit) => (
              <option key={unit} value={unit}>{unit}</option>
            ))}
          </select>
          <button type="button" className={styles.setAtHomeButton} onClick={handleSaveAtHome}>Speichern</button>
        </dd>
        <dt>Notiz</dt>
        <dd>{item.note ?? '–'}</dd>
        <dt>Liste</dt>
        <dd>{item.listId}</dd>
        <dt>Kategorie</dt>
        <dd>{item.categoryId}</dd>
      </dl>

      <button type="button" className={styles.checkButton} onClick={onCheck}>Gekauft</button>

      <details className={styles.verlauf}>
        <summary>Verlauf</summary>
        <ul>
          {history.map((entry) => (
            <li key={entry.time}>{entry.action}</li>
          ))}
        </ul>
      </details>
    </section>
  )
}