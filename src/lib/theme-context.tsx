import React, { createContext, useContext, useReducer, useEffect } from 'react'
import type { ThemeState, ThemeContextType, ThemeName } from './theme'
import {
  defaultThemeState,
  themeReducer,
  loadThemeFromLocalStorage,
  saveThemeToLocalStorage,
  resolveTheme,
} from './theme'

const ThemeContext = createContext<ThemeContextType>({
  theme: 'system',
  setTheme: (): void => {
    // no-op placeholder
  }
})

interface ThemeProviderProps {
  children: React.ReactNode
}

export function ThemeProvider(props: ThemeProviderProps): React.ReactElement {
  const storedTheme = loadThemeFromLocalStorage()
  const initialTheme = storedTheme ?? defaultThemeState.theme

  const [state, dispatch] = useReducer(themeReducer, { theme: initialTheme } as ThemeState)

  // Applies the resolved theme to <html> and follows the device preference
  // while 'system' is selected (SPEC §8.10: System/Hell/Dunkel).
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => {
      document.documentElement.setAttribute('data-theme', resolveTheme(state.theme, media.matches))
    }
    apply()
    saveThemeToLocalStorage(state.theme)
    if (state.theme !== 'system') return
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [state.theme])

  const setTheme = (theme: ThemeName): void => {
    dispatch({ type: 'SET_THEME', theme })
  }

  return (
    <ThemeContext.Provider value={{ theme: state.theme, setTheme }}>
      {props.children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextType {
  return useContext(ThemeContext)
}
