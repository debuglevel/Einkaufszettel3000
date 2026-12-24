import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useLongPress } from './useLongPress'

describe('useLongPress', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('calls the callback after the delay when pointer stays down', () => {
    const callback = vi.fn()
    const { result } = renderHook(() => useLongPress(callback, 500))
    result.current.onPointerDown()
    vi.advanceTimersByTime(500)
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('does not call the callback if the pointer is released early', () => {
    const callback = vi.fn()
    const { result } = renderHook(() => useLongPress(callback, 500))
    result.current.onPointerDown()
    result.current.onPointerUp()
    vi.advanceTimersByTime(1000)
    expect(callback).not.toHaveBeenCalled()
  })

  it('does not call the callback if the pointer leaves early', () => {
    const callback = vi.fn()
    const { result } = renderHook(() => useLongPress(callback, 500))
    result.current.onPointerDown()
    result.current.onPointerLeave()
    vi.advanceTimersByTime(1000)
    expect(callback).not.toHaveBeenCalled()
  })

  it('does not call the callback on pointer cancel', () => {
    const callback = vi.fn()
    const { result } = renderHook(() => useLongPress(callback, 500))
    result.current.onPointerDown()
    result.current.onPointerCancel()
    vi.advanceTimersByTime(1000)
    expect(callback).not.toHaveBeenCalled()
  })
})