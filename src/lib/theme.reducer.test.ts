import { describe, it, expect } from 'vitest'
import {
  themeReducer,
  resolveTheme,
  type ThemeState,
  type ThemeAction,
  defaultThemeState,
} from './theme'

describe('themeReducer', () => {
  it('follows the system preference by default (SPEC §8.10)', () => {
    expect(defaultThemeState.theme).toBe('system')
  })

  it('sets the theme explicitly', () => {
    const state: ThemeState = { theme: 'system' }
    const action: ThemeAction = { type: 'SET_THEME', theme: 'dark' }
    expect(themeReducer(state, action).theme).toBe('dark')
    expect(themeReducer({ theme: 'dark' }, { type: 'SET_THEME', theme: 'light' }).theme).toBe('light')
    expect(themeReducer({ theme: 'dark' }, { type: 'SET_THEME', theme: 'system' }).theme).toBe('system')
  })

  it('keeps the theme for unknown actions', () => {
    const state: ThemeState = { theme: 'dark' }
    expect(themeReducer(state, { type: 'UNKNOWN' } as unknown as ThemeAction)).toBe(state)
  })
})

describe('resolveTheme', () => {
  it('resolves system to light and dark by the device preference', () => {
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('system', true)).toBe('dark')
  })

  it('passes explicit choices through', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })
})
