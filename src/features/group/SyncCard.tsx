import { useEffect, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import QRCode from 'qrcode'
import { loadTurn, pairLink, reconnectSync, saveTurn, subscribeSyncStatus } from '../../sync/syncController'
import type { LiveSyncStatus } from '../../sync/liveSync'

function describe(status: LiveSyncStatus): string {
  if (status.peers > 0) {
    return `🟢 Verbunden mit ${status.peers} anderen Geräten${status.path ? ` (${status.path})` : ''}`
  }
  return `🔴 ${status.error ?? 'Kein anderes Gerät verbunden'}`
}

/** Live sync status, pairing link/QR code and TURN setting (SPEC §6.1, §15 Phase 3). */
export default function SyncCard(): ReactElement {
  const [status, setStatus] = useState<LiveSyncStatus | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [turn, setTurn] = useState(() => loadTurn() ?? { url: '', user: '', password: '' })

  useEffect(() => subscribeSyncStatus(setStatus), [])

  const showPairing = async (): Promise<void> => {
    setQr(await QRCode.toDataURL(pairLink(), { margin: 1, width: 220 }))
  }
  const submitTurn = (event: FormEvent): void => {
    event.preventDefault()
    void saveTurn(turn)
  }

  return (
    <div className="card flex flex-col gap-2 p-4">
      <span className="text-sm font-semibold uppercase tracking-wide text-ink-muted">Live-Sync</span>
      {status !== null && <p className="font-semibold" role="status" data-testid="sync-status">{describe(status)}</p>}
      <p className="text-sm text-ink-muted">Letzter Abgleich: {status?.lastSyncAt ? new Date(status.lastSyncAt).toLocaleTimeString('de-DE') : '–'}</p>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary flex-1" onClick={() => void showPairing()}>Gerät koppeln</button>
        <button type="button" className="btn btn-ghost flex-1" onClick={() => void reconnectSync()}>Neu verbinden</button>
      </div>
      {qr !== null && (
        <>
          <img className="mx-auto block rounded-2xl border border-line" src={qr} alt="Kopplungs-QR-Code" width={220} height={220} />
          <p className="text-xs text-ink-muted">Mit dem anderen Gerät scannen. Der Code gibt vollen Zugriff auf die Listen.</p>
          <button type="button" className="btn btn-ghost" onClick={() => void navigator.clipboard.writeText(pairLink())}>
            Kopplungslink kopieren
          </button>
        </>
      )}
      <details className="rounded-xl border border-line p-3">
        <summary className="cursor-pointer text-sm font-semibold">TURN-Server (nur falls die direkte Verbindung scheitert)</summary>
        <form className="mt-2 flex flex-col gap-2" onSubmit={submitTurn}>
          <input className="field" aria-label="TURN-Adresse" placeholder="turn:host:3478" value={turn.url} onChange={(e) => setTurn({ ...turn, url: e.target.value })} />
          <input className="field" aria-label="TURN-Benutzer" placeholder="Benutzer" value={turn.user} onChange={(e) => setTurn({ ...turn, user: e.target.value })} />
          <input className="field" aria-label="TURN-Passwort" placeholder="Passwort" type="password" value={turn.password} onChange={(e) => setTurn({ ...turn, password: e.target.value })} />
          <button type="submit" className="btn btn-soft">Speichern</button>
        </form>
      </details>
    </div>
  )
}
