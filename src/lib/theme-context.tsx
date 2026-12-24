import React, { createContext, useContext, useReducer, useEffect } from 'react'
import type { ThemeState, ThemeContextType } from './theme'
import {
  defaultThemeState,
  themeReducer,
  loadThemeFromLocalStorage,
  saveThemeToLocalStorage
} from './theme'

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  toggleTheme: (): void => {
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

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme)
    saveThemeToLocalStorage(state.theme)
  }, [state.theme])

  const toggleTheme = (): void => {
    dispatch({ type: 'TOGGLE_THEME' })
  }

  return (
    <ThemeContext.Provider value={{ theme: state.theme, toggleTheme }}>
      {props.children}
    </ThemeContext.Provider>
  )
}

export function useTheme(): ThemeContextType {
  return useContext(ThemeContext)
}
