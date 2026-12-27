import type { ReactElement } from 'react'

export type ItemMenuAction = 'details' | 'abcheck' | 'reactivate' | 'symbol' | 'delete'

export interface ItemMenuProps {
  itemName: string
  /** Whether the item is already bought: the menu then offers „Reaktivieren“. */
  checked?: boolean
  onSelect: (action: ItemMenuAction) => void
  onClose: () => void
}

/** Long-press / "⋯" menu for an item: Details, Abhaken, Löschen (SPEC §8.4). */
export default function ItemMenu({ itemName, checked = false, onSelect, onClose }: ItemMenuProps): ReactElement {
  return (
    <div className="overlay flex-col items-stretch" role="dialog" aria-label={`Menü für ${itemName}`}>
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Menü schließen"
        onClick={onClose}
      />
      <div className="mx-auto mb-0 w-full max-w-2xl rounded-t-3xl bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl">
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className="btn btn-secondary w-full justify-start"
            onClick={() => onSelect('details')}
          >Details</button>
          {checked ? (
            <button
              type="button"
              className="btn btn-secondary w-full justify-start"
              onClick={() => onSelect('reactivate')}
            >Reaktivieren</button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary w-full justify-start"
              onClick={() => onSelect('abcheck')}
            >Abhaken</button>
          )}
          <button
            type="button"
            className="btn btn-secondary w-full justify-start"
            onClick={() => onSelect('symbol')}
          >Symbol wählen</button>
          <button
            type="button"
            className="btn btn-secondary-danger w-full justify-start"
            onClick={() => onSelect('delete')}
          >Löschen</button>
        </div>
        <button type="button" className="btn btn-secondary mt-3 w-full" onClick={onClose}>Schließen</button>
      </div>
    </div>
  )
}
