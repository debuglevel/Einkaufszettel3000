export type ThemeName = 'light' | 'dark'

export interface ThemeState {
  theme: ThemeName
}

export type ThemeAction =
  | { type: 'SET_THEME'; theme: ThemeName }
  | { type: 'TOGGLE_THEME' }

export interface ThemeContextType {
  theme: ThemeName
  toggleTheme: () => void
}

export const defaultThemeState: ThemeState = {
  theme: 'light'
}

export function themeReducer(state: ThemeState, action: ThemeAction): ThemeState {
  switch (action.type) {
    case 'SET_THEME':
      return { ...state, theme: action.theme }
    case 'TOGGLE_THEME':
      return { ...state, theme: state.theme === 'light' ? 'dark' : 'light' }
    default:
      return state
  }
}

export function saveThemeToLocalStorage(theme: string): void {
  try {
    localStorage.setItem('einkaufszettel3000.theme', theme)
  } catch {
    // localStorage may be unavailable in private mode
  }
}

export function loadThemeFromLocalStorage(): ThemeName | null {
  try {
    const stored = localStorage.getItem('einkaufszettel3000.theme')
    if (stored === 'light' || stored === 'dark') {
      return stored
    }
  } catch {
    // localStorage may be unavailable
  }
  return null
}

