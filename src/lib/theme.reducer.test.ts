import { describe, it, expect } from 'vitest'
import {
  themeReducer,
  type ThemeState,
  type ThemeAction,
  defaultThemeState,
} from './theme'

describe('themeReducer', () => {
  const toggleAction: ThemeAction = { type: 'TOGGLE_THEME' }
  const setThemeAction: ThemeAction = { type: 'SET_THEME', theme: 'light' }

  it('starts with light theme by default', () => {
    const state: ThemeState = themeReducer(defaultThemeState, toggleAction)
    expect(state.theme).toBe('dark')
  })

  it('toggles to dark from light', () => {
    const state: ThemeState = { theme: 'light' }
    const next = themeReducer(state, toggleAction)
    expect(next.theme).toBe('dark')
  })

  it('toggles back to light from dark', () => {
    const state: ThemeState = { theme: 'dark' }
    const next = themeReducer(state, toggleAction)
    expect(next.theme).toBe('light')
  })

  it('sets theme explicitly', () => {
    const state: ThemeState = { theme: 'dark' }
    const next = themeReducer(state, setThemeAction)
    expect(next.theme).toBe('light')
  })
})
