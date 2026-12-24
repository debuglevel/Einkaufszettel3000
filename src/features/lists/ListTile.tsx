import { useCallback, useRef } from 'react'
import type { ReactElement } from 'react'
import { useLongPress } from './useLongPress'
import styles from './localList.module.css'

export interface ListTileProps {
  itemId: string
  name: string
  qtyAmount: number
  qtyUnit: string
  /** What a single tap on the tile does (SPEC §8.4 tap‑behaviour setting). */
  onTapCheck: boolean
  onCheck: (itemId: string) => void
  onOpenDetail: (itemId: string) => void
  onOpenMenu: (itemId: string) => void
}

/** One tile in the list: single tap checks the item or opens its detail view,
 *  long press (or the "⋯" button) opens the item menu (SPEC §8.4). */
export default function ListTile(props: ListTileProps): ReactElement {
  const { itemId, name, qtyAmount, qtyUnit, onTapCheck, onCheck, onOpenDetail, onOpenMenu } = props
  const suppressClick = useRef(false)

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
      className={styles.tile}
      role="button"
      tabIndex={0}
      onPointerDown={longPress.onPointerDown}
      onPointerUp={longPress.onPointerUp}
      onPointerLeave={longPress.onPointerLeave}
      onPointerCancel={longPress.onPointerCancel}
      onClick={handleTap}
      aria-label={`${name}, ${qtyAmount} ${qtyUnit}`}
    >
      <span className={styles.itemName}>{name}</span>
      <span className={styles.qty}>{qtyAmount} {qtyUnit}</span>
      <button
        type="button"
        className={styles.menuButton}
        aria-label={`Menü öffnen: ${name}`}
        onClick={handleMenuButtonClick}
      >
        ⋯
      </button>
    </li>
  )
}