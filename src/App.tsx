import React from 'react'
import { useTheme } from './lib/theme-context'
import styles from './ui/styles/app.module.css'

export default function App(): React.ReactElement {
  const themeContext = useTheme()
  const theme = themeContext.theme
  const toggleTheme = themeContext.toggleTheme

  return (
    <div className={styles.appRoot} data-theme={theme}>
      <header className={styles.appHeader}>
        <h1 className={styles.appTitle}>Einkaufszettel3000</h1>
        <button
          type="button"
          className={styles.themeToggle}
          onClick={toggleTheme}
          aria-label={theme === 'light' ? 'Zum Dunkelmodus wechseln' : 'Zum Hellmodus wechseln'}
        >
          {theme === 'light' ? '🌙' : '☀️'}
        </button>
      </header>
      <main className={styles.appMain}>
        <p>Willkommen bei Einkaufszettel3000.</p>
        <p>Diese App läuft lokal-first und ist auch offline verfügbar.</p>
      </main>
    </div>
  )
}
