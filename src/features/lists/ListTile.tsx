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
}

/** One tile in the list: single tap checks the item or opens its detail view,
 *  long press (or the "⋯" button) opens the item menu (SPEC §8.4). */
export default function ListTile(props: ListTileProps): ReactElement {
  const { itemId, name, qtyAmount, qtyUnit, categoryId, onTapCheck, onCheck, onOpenDetail, onOpenMenu } = props
  const suppressClick = useRef(false)
  const visual = categoryVisual(categoryId)

  const longPress = useLongPress(() => {
    suppressClick.current = true
    onOpenMenu(itemId)
  }, 500)

  const handleTap = useCallback(
    () => {
      if (suppressClick.current) {
        suppressClick.current = false
        return
      }
      if (onTapCheck) {
        onCheck(itemId)
      } else {
        onOpenDetail(itemId)
      }
    },
    [itemId, onTapCheck, onCheck, onOpenDetail],
  )

  const handleMenuButtonClick = useCallback(() => {
    suppressClick.current = true
    onOpenMenu(itemId)
  }, [itemId, onOpenMenu])

  return (
    <li
      className="relative min-h-[3.5rem] select-none overflow-hidden rounded-2xl border border-line bg-card p-3 pl-5 shadow-sm transition-transform duration-100 active:scale-[0.98]"
      role="button"
      tabIndex={0}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerLeave={longPress.onPointerLeave}
      onPointerCancel={longPress.onPointerCancel}
      onClick={handleTap}
      aria-label={`${name}, ${qtyAmount} ${unitDisplay(qtyUnit)}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1.5"
        style={{ backgroundColor: visual.accent }}
      />
      <span className="flex items-start gap-2">
        <span aria-hidden="true" className="text-lg leading-none">{visual.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{name}</span>
          <span className="block text-sm text-ink-muted">{qtyAmount} {unitDisplay(qtyUnit)}</span>
        </span>
        <button
          type="button"
          className="-mr-1 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-lg text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
          aria-label={`Menü öffnen: ${name}`}
          onClick={handleMenuButtonClick}
        >
          ⋯
        </button>
      </span>
    </li>
  )
}
