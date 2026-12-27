import { useCallback, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import JoinScreen from '../join/JoinScreen'
import { joinFragmentFromText } from '../../lib/joinLink'
import { ensureGroupContext, setJoinPending } from '../../sync/groupContext'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import { getAppDatabase } from '../../data/appDatabase'
import QrScannerView from './QrScannerView'

export interface OnboardingViewProps {
  /** Called when a group exists (created solo or joined) and the app can start. */
  onDone(): void
}

type OnboardingStep = 'choice' | 'join'

/**
 * First-start screen (user feedback): use the app alone (create a new social
 * group) or join a group by scanning the invite QR code or entering the link.
 */
export default function OnboardingView(props: OnboardingViewProps): ReactElement {
  const [step, setStep] = useState<OnboardingStep>('choice')
  const [soloName, setSoloName] = useState('Einkaufsgruppe')
  const [joinLink, setJoinLink] = useState('')
  const [joinFragment, setJoinFragment] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scannerRef = useRef(false)

  const createSoloGroup = useCallback(async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      // The onboarding suppressed the automatic genesis; lift it and create explicitly.
      await setJoinPending(database, false)
      const name = soloName.trim() === '' ? 'Einkaufsgruppe' : soloName.trim()
      await ensureGroupContext(database, device, undefined, name)
      props.onDone()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      setBusy(false)
    }
  }, [soloName, props])

  const openJoin = useCallback((text: string): void => {
    const fragment = joinFragmentFromText(text)
    if (fragment === null) {
      setError('Das sieht nicht nach einer Einladung aus. Bitte den Link aus der Einladung einf\u00fcgen.')
      return
    }
    setError(null)
    setJoinFragment(fragment)
  }, [])

  const handleScan = useCallback((text: string): void => {
    if (scannerRef.current) return
    scannerRef.current = true
    openJoin(text)
  }, [openJoin])

  if (joinFragment !== null) {
    // The existing join flow takes over; finishing lands back in the app.
    return (
      <div className="flex min-h-dvh flex-col bg-canvas text-ink">
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
          <JoinScreen fragment={joinFragment} />
        </main>
      </div>
    )
  }

  if (step === 'join') {
    return (
      <div className="flex min-h-dvh flex-col bg-canvas text-ink">
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
          <header className="mb-4 flex items-center justify-between">
            <h1 className="text-xl font-bold">Gruppe beitreten</h1>
            <button
              type="button"
              className="inline-flex size-12 items-center justify-center rounded-full text-xl transition-colors hover:bg-primary-soft"
              onClick={() => { scannerRef.current = false; setStep('choice') }}
              aria-label="Zur\u00fcck"
            >✕</button>
          </header>

          <QrScannerView
            title="QR-Code scannen"
            hint="Richte die Kamera auf den QR-Code der Einladung."
            onResult={handleScan}
            onError={setError}
          />

          <div className="card mt-3 p-4">
            <label className="text-sm font-semibold" htmlFor="onboarding-join-link">Oder Link einfügen</label>
            <input
              id="onboarding-join-link"
              className="field mt-2 w-full"
              value={joinLink}
              onChange={(event) => setJoinLink(event.target.value)}
              placeholder="Einladungslink"
            />
            <button
              type="button"
              className="btn btn-secondary mt-2 w-full"
              onClick={() => openJoin(joinLink)}
            >
              Einladung öffnen
            </button>
          </div>

          {error !== null && <p className="mt-3 font-semibold text-danger" role="alert">{error}</p>}
        </main>
      </div>
    )
  }

  return (
    <div className="flex min-h-dvh flex-col bg-canvas text-ink">
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
        <header className="mb-4">
          <h1 className="text-xl font-bold">Willkommen bei Einkaufszettel3000</h1>
          <p className="mt-1 text-sm text-ink-muted">Wie möchtest du starten?</p>
        </header>

        <div className="card p-4">
          <h2 className="text-base font-bold">Alleine verwenden</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Erstellt eine neue Gruppe, in der du allein bist. Später kannst du andere einladen.
          </p>
          <label className="mt-3 block text-sm font-semibold" htmlFor="onboarding-group-name">Gruppenname</label>
          <input
            id="onboarding-group-name"
            className="field mt-1 w-full"
            value={soloName}
            onChange={(event) => setSoloName(event.target.value)}
            aria-label="Gruppenname"
          />
          <button
            type="button"
            className="btn btn-primary mt-3 w-full"
            data-testid="onboarding-solo"
            disabled={busy}
            onClick={() => void createSoloGroup()}
          >
            Gruppe erstellen
          </button>
        </div>

        <div className="card mt-3 p-4">
          <h2 className="text-base font-bold">Gruppe beitreten</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Scanne den QR-Code aus der Einladung oder füge den Einladungslink ein.
          </p>
          <button
            type="button"
            className="btn btn-secondary mt-3 w-full"
            data-testid="onboarding-join"
            onClick={() => setStep('join')}
          >
            QR-Code scannen oder Link eingeben
          </button>
        </div>

        {error !== null && <p className="mt-3 font-semibold text-danger" role="alert">{error}</p>}
        {busy && <p className="mt-3 text-sm text-ink-muted" role="status">Gruppe wird erstellt…</p>}
      </main>
    </div>
  )
}
