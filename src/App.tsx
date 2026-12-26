import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { useTheme } from './lib/theme-context'
import LocalListView from './features/lists/LocalListView'
import ChatView from './features/chat/ChatView'
import TechnikView from './features/technik/TechnikView'
import StoreView from './features/store/StoreView'
import RecipeImportView from './features/recipe-import/RecipeImportView'
import GroupView from './features/group/GroupView'
import JoinScreen from './features/join/JoinScreen'
import { useChat } from './features/chat/useChat'

type Tab = 'liste' | 'chat' | 'gruppe' | 'technik' | 'stores' | 'rezept'

const NAV_ITEMS: ReadonlyArray<{ id: Tab; label: string; icon: string }> = [
  { id: 'liste', label: 'Liste', icon: '📝' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'gruppe', label: 'Gruppe', icon: '👥' },
  { id: 'technik', label: 'Technik', icon: '🔧' },
  { id: 'stores', label: 'Stores', icon: '🏪' },
  { id: 'rezept', label: 'Rezept', icon: '📖' },
]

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
  const [activeTab, setActiveTab] = useState<Tab>('liste')
  const [joinFragment, setJoinFragment] = useState(() => readJoinFragment(window.location.hash))
  const chat = useChat()

  useEffect(() => {
    const onHashChange = () => setJoinFragment(readJoinFragment(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (joinFragment !== null) {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas text-ink">
        <header className="sticky top-0 z-30 border-b border-line bg-card/95 px-4 py-3 backdrop-blur">
          <h1 className="text-xl font-bold tracking-tight">Einkaufszettel3000</h1>
        </header>
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-4">
          <JoinScreen fragment={joinFragment} />
        </main>
      </div>
    )
  }

  const unreadSuffix = chat.unreadCount > 0 ? ` (${chat.unreadCount})` : ''

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-card/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between">
          <h1 className="text-xl font-bold tracking-tight">Einkaufszettel3000</h1>
          <button
            type="button"
            className="inline-flex size-12 items-center justify-center rounded-full text-xl transition-colors hover:bg-primary-soft"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? 'Zum Dunkelmodus wechseln' : 'Zum Hellmodus wechseln'}
          >
            {theme === 'light' ? '🌙' : '☀️'}
          </button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-28 pt-4">
        {activeTab === 'liste' ? <LocalListView /> : activeTab === 'chat' ? <ChatView chat={chat} /> : activeTab === 'gruppe' ? <GroupView /> : activeTab === 'technik' ? <TechnikView /> : activeTab === 'stores' ? <StoreView /> : <RecipeImportView />}
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur"
        aria-label="Hauptnavigation"
      >
        <div className="mx-auto flex w-full max-w-2xl justify-around px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`flex min-h-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
                  active ? 'bg-primary-soft text-primary-strong' : 'text-ink-muted hover:text-ink'
                }`}
                onClick={() => setActiveTab(item.id)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <span aria-hidden="true" className="text-lg leading-none">{item.icon}</span>
                <span>{item.label}{item.id === 'chat' ? unreadSuffix : ''}</span>
              </button>
            )
          })
        }
        </div>
      </nav>
    </div>
  )
}
