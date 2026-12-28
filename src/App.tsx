import { useCallback, useEffect, useState } from 'react'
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
import { readJoinFragment } from './lib/joinLink'
import { loadGroupContext, setJoinPending } from './sync/groupContext'
import { getAppDatabase } from './data/appDatabase'
import OnboardingView from './features/onboarding/OnboardingView'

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

const TAB_IDS = NAV_ITEMS.map((item) => item.id)

/** The tab id encoded in a `#/<tab>` hash, or null (join links never match). */
function readTabHash(hash: string): Tab | null {
  const id = readViewHash(hash, TAB_IDS)
  return id === null ? null : (id as Tab)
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
  const [groupPresence, setGroupPresence] = useState<'loading' | 'missing' | 'ready'>('loading')

  useEffect(() => {
    const onHashChange = () => {
      setJoinFragment(readJoinFragment(window.location.hash))
      const tab = readTabHash(window.location.hash)
      if (tab !== null) {
        setActiveTab(tab)
      }
      void recheckGroupPresence()
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // First start (user feedback): no group yet? show the onboarding choice.
  const recheckGroupPresence = useCallback(async (): Promise<void> => {
    const context = await loadGroupContext(getAppDatabase()).catch(() => null)
    setGroupPresence(context === null ? 'missing' : 'ready')
    if (context === null) {
      // Suppress the automatic genesis while the onboarding choice is open.
      void setJoinPending(getAppDatabase(), true)
    }
  }, [])

  useEffect(() => {
    void recheckGroupPresence()
  }, [recheckGroupPresence])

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

  if (groupPresence === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-ink">
        <p className="text-ink-muted">Lädt…</p>
      </div>
    )
  }

  if (groupPresence === 'missing') {
    return <OnboardingView onDone={() => void recheckGroupPresence()} />
  }

  return <MainApp activeTab={activeTab} onOpenTab={openTab} />
}

/** The normal tab UI; mounted only once a group exists (its hooks open the store). */
function MainApp(props: { activeTab: Tab; onOpenTab(tab: Tab): void }): ReactElement {
  const chat = useChat()
  const unreadSuffix = chat.unreadCount > 0 ? ` (${chat.unreadCount})` : ''

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <main className="mx-auto w-full max-w-2xl flex-1 px-2 pb-24 pt-3 sm:px-4 sm:pb-28 sm:pt-6">
        {props.activeTab === 'liste' ? <LocalListView /> : props.activeTab === 'chat' ? <ChatView chat={chat} /> : props.activeTab === 'gruppe' ? <GroupView /> : props.activeTab === 'technik' ? <TechnikView /> : props.activeTab === 'stores' ? <StoreView /> : props.activeTab === 'rezept' ? <RecipeImportView /> : <SettingsView />}
      </main>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 backdrop-blur"
        aria-label="Hauptnavigation"
      >
        <div className="mx-auto flex w-full max-w-2xl justify-around px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1">
          {NAV_ITEMS.map((item) => {
            const active = props.activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                className={`flex min-h-[3.25rem] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[0.6875rem] font-semibold transition-colors ${
                  active ? 'bg-primary-soft text-primary-strong ring-1 ring-primary/40' : 'text-ink-muted hover:text-ink'
                }`}
                onClick={() => props.onOpenTab(item.id)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
              >
                <span aria-hidden="true" className="text-lg leading-none">{item.icon}</span>
                <span className="truncate">{item.label}{item.id === 'chat' ? unreadSuffix : ''}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
