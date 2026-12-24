import type { ReactElement } from 'react'
import styles from './localList.module.css'

export type ItemMenuAction = 'details' | 'abcheck' | 'delete'

export interface ItemMenuProps {
  itemName: string
  onSelect: (action: ItemMenuAction) => void
  onClose: () => void
}

/** Long-press / "⋯" menu for an item: Details, Abhaken, Löschen (SPEC §8.4). */
export default function ItemMenu({ itemName, onSelect, onClose }: ItemMenuProps): ReactElement {
  return (
    <div className={styles.itemMenuOverlay} role="dialog" aria-label={`Menü für ${itemName}`}>
      <div className={styles.itemMenuPanel}>
        <button type="button" className={styles.itemMenuButton} onClick={() => onSelect('details')}>Details</button>
        <button type="button" className={styles.itemMenuButton} onClick={() => onSelect('abcheck')}>Abhaken</button>
        <button type="button" className={styles.itemMenuButton} onClick={() => onSelect('delete')}>Löschen</button>
        <button type="button" className={styles.itemMenuButton} onClick={onClose}>Schließen</button>
      </div>
    </div>
  )
}