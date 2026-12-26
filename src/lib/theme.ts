export type ThemeName = 'light' | 'dark' | 'system'

export interface ThemeState {
  theme: ThemeName
}

export type ThemeAction =
  | { type: 'SET_THEME'; theme: ThemeName }

export interface ThemeContextType {
  /** The stored selection: 'system' follows the device preference. */
  theme: ThemeName
  setTheme: (theme: ThemeName) => void
}

export const defaultThemeState: ThemeState = {
  theme: 'system'
}

export function themeReducer(state: ThemeState, action: ThemeAction): ThemeState {
  switch (action.type) {
    case 'SET_THEME':
      return { ...state, theme: action.theme }
    default:
      return state
  }
}

/** Resolves the stored selection to the theme actually applied. */
export function resolveTheme(theme: ThemeName, prefersDark: boolean): 'light' | 'dark' {
  if (theme === 'system') {
    return prefersDark ? 'dark' : 'light'
  }
  return theme
}

export function saveThemeToLocalStorage(theme: ThemeName): void {
  try {
    localStorage.setItem('einkaufszettel3000.theme', theme)
  } catch {
    // localStorage may be unavailable in private mode
  }
}

export function loadThemeFromLocalStorage(): ThemeName | null {
  try {
    const stored = localStorage.getItem('einkaufszettel3000.theme')
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored
    }
  } catch {
    // localStorage may be unavailable in private mode
  }
  return null
}
