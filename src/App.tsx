import { useState } from 'react'
import type { ReactElement } from 'react'
import { useTheme } from './lib/theme-context'
import styles from './ui/styles/app.module.css'
import LocalListView from './features/lists/LocalListView'
import ChatView from './features/chat/ChatView'
import TechnikView from './features/technik/TechnikView'
import StoreView from './features/store/StoreView'
import RecipeImportView from './features/recipe-import/RecipeImportView'
import { useChat } from './features/chat/useChat'

export default function App(): ReactElement {
  const themeContext = useTheme()
  const theme = themeContext.theme
  const toggleTheme = themeContext.toggleTheme
  const [activeTab, setActiveTab] = useState<'liste' | 'chat' | 'technik' | 'stores' | 'rezept'>('liste')
  const chat = useChat()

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
        {activeTab === 'liste' ? <LocalListView /> : activeTab === 'chat' ? <ChatView chat={chat} /> : activeTab === 'technik' ? <TechnikView /> : activeTab === 'stores' ? <StoreView /> : <RecipeImportView />}
      </main>
      <nav className={styles.bottomNav}>
        <button
          type="button"
          className={activeTab === 'liste' ? styles.navButtonActive : styles.navButton}
          onClick={() => setActiveTab('liste')}
          aria-label="Liste"
        >
          Liste
        </button>
        <button
          type="button"
          className={activeTab === 'chat' ? styles.navButtonActive : styles.navButton}
          onClick={() => setActiveTab('chat')}
          aria-label="Chat"
        >
          Chat{chat.unreadCount > 0 ? ` (${chat.unreadCount})` : ''}
        </button>
        <button
          type="button"
          className={activeTab === 'technik' ? styles.navButtonActive : styles.navButton}
          onClick={() => setActiveTab('technik')}
          aria-label="Technik"
        >
          Technik
        </button>
        <button
          type="button"
          className={activeTab === 'stores' ? styles.navButtonActive : styles.navButton}
          onClick={() => setActiveTab('stores')}
          aria-label="Stores"
        >
          Stores
        </button>
        <button
          type="button"
          className={activeTab === 'rezept' ? styles.navButtonActive : styles.navButton}
          onClick={() => setActiveTab('rezept')}
          aria-label="Rezept"
        >
          Rezept
        </button>
      </nav>
    </div>
  )
}
