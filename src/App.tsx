import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import LocalListView from './features/lists/LocalListView'
import ChatView from './features/chat/ChatView'
import TechnikView from './features/technik/TechnikView'
import StoreView from './features/store/StoreView'
import RecipeImportView from './features/recipe-import/RecipeImportView'
import GroupView from './features/group/GroupView'
import JoinScreen from './features/join/JoinScreen'
import SettingsView from './features/settings/SettingsView'
import { useChat } from './features/chat/useChat'
import { loadLastTab, saveLastTab } from './lib/settings'
import { readViewHash } from './lib/viewHash'

type Tab = 'liste' | 'chat' | 'gruppe' | 'technik' | 'stores' | 'rezept' | 'mehr'

const NAV_ITEMS: ReadonlyArray<{ id: Tab; label: string; icon: string }> = [
  { id: 'gruppe', label: 'Gruppen', icon: '👥' },
  { id: 'liste', label: 'Listen', icon: '📝' },
  { id: 'chat', label: 'Chat', icon: '💬' },
  { id: 'stores', label: 'Läden', icon: '🏪' },
  { id: 'rezept', label: 'Rezept', icon: '📖' },
  { id: 'mehr', label: 'Einstellungen', icon: '⚙️' },
  { id: 'technik', label: 'Technik', icon: '🔧' },
]

const JOIN_HASH_PATTERN = /^#\/join\/(.*)$/
const TAB_IDS = NAV_ITEMS.map((item) => item.id)

/** The tab id encoded in a `#/<tab>` hash, or null (join links never match). */
function readTabHash(hash: string): Tab | null {
  const id = readViewHash(hash, TAB_IDS)
  return id === null ? null : (id as Tab)
}

/** Extract the encoded join payload from `#/join/<payload>` (null = normal app). */
export function readJoinFragment(hash: string): string | null {
  const match = hash.match(JOIN_HASH_PATTERN)
  return match === null ? null : match[1]
}

export default function App(): ReactElement {
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    const fromHash = readTabHash(window.location.hash)
    if (fromHash !== null) {
      return fromHash
    }
    const stored = loadLastTab(TAB_IDS)
    return stored !== null && TAB_IDS.includes(stored as Tab) ? (stored as Tab) : 'liste'
  })
  const [joinFragment, setJoinFragment] = useState(() => readJoinFragment(window.location.hash))
  const chat = useChat()

  useEffect(() => {
    const onHashChange = () => {
      setJoinFragment(readJoinFragment(window.location.hash))
      const tab = readTabHash(window.location.hash)
      if (tab !== null) {
        setActiveTab(tab)
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // A reload stays on the same tab (user feedback).
  useEffect(() => {
    saveLastTab(activeTab)
  }, [activeTab])

  // Reload-safe URL (user feedback): keep the hash in sync with the active tab.
  // replaceState avoids polluting the history; navigation uses openTab instead.
  useEffect(() => {
    if (joinFragment === null && (window.location.hash === '' || window.location.hash === '#')) {
      window.history.replaceState(null, '', `#/${activeTab}`)
    }
  }, [activeTab, joinFragment])

  /** Switching a tab also updates the URL hash (reload-safe, back-button friendly). */
  const openTab = (tab: Tab): void => {
    setActiveTab(tab)
    const target = `#/${tab}`
    if (window.location.hash !== target) {
      window.location.hash = target
    }
  }

  if (joinFragment !== null) {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas text-ink">
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
          <JoinScreen fragment={joinFragment} />
        </main>
      </div>
    )
  }

  const unreadSuffix = chat.unreadCount > 0 ? ` (${chat.unreadCount})` : ''

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-28 pt-6">
        {activeTab === 'liste' ? <LocalListView /> : activeTab === 'chat' ? <ChatView chat={chat} /> : activeTab === 'gruppe' ? <GroupView /> : activeTab === 'technik' ? <TechnikView /> : activeTab === 'stores' ? <StoreView /> : activeTab === 'rezept' ? <RecipeImportView /> : <SettingsView />}
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur"
        aria-label="Hauptnavigation"
      >
        <div className="mx-auto flex w-full max-w-2xl justify-around px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.6875rem] font-semibold transition-colors ${
                  active ? 'bg-primary-soft text-primary-strong' : 'text-ink-muted hover:text-ink'
                }`}
                onClick={() => openTab(item.id)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <span aria-hidden="true" className="text-lg leading-none">{item.icon}</span>
                <span className="truncate">{item.label}{item.id === 'chat' ? unreadSuffix : ''}</span>
              </button>
            )
          })
        }
        </div>
      </nav>
    </div>
  )
}
