import { useCallback, useRef } from 'react'

export interface LongPressHandlers {
  onPointerDown: () => void
  onPointerUp: () => void
  onPointerLeave: () => void
  onPointerCancel: () => void
}

/** Long press (500 ms) on a tile, SPEC §8.4. Cancels when the pointer is
 *  released or leaves the element before the delay elapses. The handlers take
 *  no arguments so they can be attached directly to React pointer events. */
export function useLongPress(callback: () => void, delay = 500): LongPressHandlers {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const onPointerDown = useCallback(() => {
    clearTimer()
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      callback()
    }, delay)
  }, [callback, delay, clearTimer])

  const onPointerUp = useCallback(() => {
    clearTimer()
  }, [clearTimer])

  const onPointerLeave = useCallback(() => {
    clearTimer()
  }, [clearTimer])

  const onPointerCancel = useCallback(() => {
    clearTimer()
  }, [clearTimer])

  return { onPointerDown, onPointerUp, onPointerLeave, onPointerCancel }
}