import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { useTheme } from './lib/theme-context'
import styles from './ui/styles/app.module.css'
import LocalListView from './features/lists/LocalListView'
import ChatView from './features/chat/ChatView'
import TechnikView from './features/technik/TechnikView'
import StoreView from './features/store/StoreView'
import RecipeImportView from './features/recipe-import/RecipeImportView'
import GroupView from './features/group/GroupView'
import JoinScreen from './features/join/JoinScreen'
import { useChat } from './features/chat/useChat'

const JOIN_HASH_PATTERN = /^#\/join\/(.*)$/

/** Extract the encoded join payload from `#/join/<payload>` (null = normal app). */
export function readJoinFragment(hash: string): string | null {
  const match = hash.match(JOIN_HASH_PATTERN)
  return match === null ? null : match[1]
}

export default function App(): ReactElement {
  const themeContext = useTheme()
  const theme = themeContext.theme
  const toggleTheme = themeContext.toggleTheme
  const [activeTab, setActiveTab] = useState<'liste' | 'chat' | 'gruppe' | 'technik' | 'stores' | 'rezept'>('liste')
  const [joinFragment, setJoinFragment] = useState(() => readJoinFragment(window.location.hash))
  const chat = useChat()

  useEffect(() => {
    const onHashChange = () => setJoinFragment(readJoinFragment(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (joinFragment !== null) {
    return (
      <div className={styles.appRoot} data-theme={theme}>
        <header className={styles.appHeader}>
          <h1 className={styles.appTitle}>Einkaufszettel3000</h1>
        </header>
        <main className={styles.appMain}>
          <JoinScreen fragment={joinFragment} />
        </main>
      </div>
    )
  }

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
        {activeTab === 'liste' ? <LocalListView /> : activeTab === 'chat' ? <ChatView chat={chat} /> : activeTab === 'gruppe' ? <GroupView /> : activeTab === 'technik' ? <TechnikView /> : activeTab === 'stores' ? <StoreView /> : <RecipeImportView />}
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
          className={activeTab === 'gruppe' ? styles.navButtonActive : styles.navButton}
          onClick={() => setActiveTab('gruppe')}
          aria-label="Gruppe"
        >
          Gruppe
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
