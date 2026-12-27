import type { ReactElement } from 'react'

export type ItemMenuAction = 'details' | 'abcheck' | 'delete'

export interface ItemMenuProps {
  itemName: string
  onSelect: (action: ItemMenuAction) => void
  onClose: () => void
}

/** Long-press / "⋯" menu for an item: Details, Abhaken, Löschen (SPEC §8.4). */
export default function ItemMenu({ itemName, onSelect, onClose }: ItemMenuProps): ReactElement {
  return (
    <div className="overlay flex-col items-stretch" role="dialog" aria-label={`Menü für ${itemName}`}>
      <button
        type="button"
        className="flex-1 cursor-default"
        aria-label="Menü schließen"
        onClick={onClose}
      />
      <div className="mx-auto mb-0 w-full max-w-2xl rounded-t-3xl bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl">
        <button
          type="button"
          className="btn btn-secondary w-full justify-start"
          onClick={() => onSelect('details')}
        >Details</button>
        <button
          type="button"
          className="btn btn-secondary w-full justify-start"
          onClick={() => onSelect('abcheck')}
        >abhaken</button>
        <button
          type="button"
          className="btn btn-secondary-danger w-full justify-start"
          onClick={() => onSelect('delete')}
        >löschen</button>
        <button type="button" className="btn btn-secondary mt-2 w-full" onClick={onClose}>schließen</button>
      </div>
    </div>
  )
}
