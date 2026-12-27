import { useCallback, useRef } from 'react'
import type { ReactElement } from 'react'
import { useLongPress } from './useLongPress'
import { categoryVisual } from '../../ui/categoryVisual'
import { unitDisplay } from '../../domain/types'

export interface ListTileProps {
  itemId: string
  name: string
  qtyAmount: number
  qtyUnit: string
  categoryId: string | null
  /** What a single tap on the tile does (SPEC §8.4 tap‑behaviour setting). */
  onTapCheck: boolean
  onCheck: (itemId: string) => void
  onOpenDetail: (itemId: string) => void
  onOpenMenu: (itemId: string) => void
  /** Checked tiles are shown in the separated "Abgehakt" section with a gray background. */
  checked?: boolean
  /** The item note, shown as a small line in the overview (user feedback). */
  note?: string | null
}

/** One tile in the list: single tap checks the item or opens its detail view,
 *  long press (or the "⋯" button) opens the item menu (SPEC §8.4). */
export default function ListTile(props: ListTileProps): ReactElement {
  const { itemId, name, qtyAmount, qtyUnit, categoryId, onTapCheck, onCheck, onOpenDetail, onOpenMenu, checked = false, note = null } = props
  const suppressClick = useRef(false)
  const visual = categoryVisual(categoryId)

  const longPress = useLongPress(() => {
    suppressClick.current = true
    // A checked tile is re-activated by a long press (user feedback); an open tile opens the menu.
    if (checked) {
      onCheck(itemId)
    } else {
      onOpenMenu(itemId)
    }
  }, 500)

  const handleTap = useCallback(
    () => {
      if (suppressClick.current) {
        suppressClick.current = false
        return
      }
      // A checked tile opens its details on tap; the long press re-activates it.
      if (checked) {
        onOpenDetail(itemId)
        return
      }
      if (onTapCheck) {
        onCheck(itemId)
      } else {
        onOpenDetail(itemId)
      }
    },
    [itemId, onTapCheck, onCheck, onOpenDetail, checked],
  )

  const handleMenuButtonClick = useCallback(() => {
    suppressClick.current = true
    onOpenMenu(itemId)
  }, [itemId, onOpenMenu])

  return (
    <li
      className={`relative aspect-square select-none overflow-hidden rounded-2xl border border-line p-2 pl-3.5 shadow-sm transition-transform duration-100 active:scale-[0.98] ${checked ? 'bg-ink/10' : 'bg-card'}`}
      role="button"
      tabIndex={0}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerLeave={longPress.onPointerLeave}
      onPointerCancel={longPress.onPointerCancel}
      onClick={handleTap}
      aria-label={checked ? `${name}, abgehakt` : `${name}, ${qtyAmount} ${unitDisplay(qtyUnit)}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: visual.accent }}
      />
      <button
        type="button"
        className="absolute right-1 top-1 inline-flex size-7 items-center justify-center rounded-lg text-base text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
        aria-label={`Menü öffnen: ${name}`}
        onClick={handleMenuButtonClick}
      >
        ⋯
      </button>
      <span className="flex h-full flex-col gap-0.5">
        <span aria-hidden="true" className="text-lg leading-none">{visual.emoji}</span>
        <span className="line-clamp-2 text-xs font-semibold leading-tight">{name}</span>
        {note !== null && note !== '' ? (
          <span className="truncate text-[0.6rem] italic text-ink-muted">{note}</span>
        ) : null}
        <span className="mt-auto text-[0.65rem] text-ink-muted">{qtyAmount} {unitDisplay(qtyUnit)}</span>
      </span>
    </li>
  )
}
