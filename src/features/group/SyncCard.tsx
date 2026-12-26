import { useEffect, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import QRCode from 'qrcode'
import { loadTurn, pairLink, reconnectSync, saveTurn, subscribeSyncStatus } from '../../sync/syncController'
import type { LiveSyncStatus } from '../../sync/liveSync'
import styles from './group.module.css'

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
    <div className={styles.groupCard}>
      <span className={styles.sectionTitle}>Live-Sync</span>
      {status !== null && <p role="status" data-testid="sync-status">{describe(status)}</p>}
      <p>Letzter Abgleich: {status?.lastSyncAt ? new Date(status.lastSyncAt).toLocaleTimeString('de-DE') : '–'}</p>
      <div className={styles.inviteButtons}>
        <button type="button" className={styles.inviteButton} onClick={() => void showPairing()}>Gerät koppeln</button>
        <button type="button" className={styles.inviteButton} onClick={() => void reconnectSync()}>Neu verbinden</button>
      </div>
      {qr !== null && (
        <>
          <img className={styles.qrImage} src={qr} alt="Kopplungs-QR-Code" width={220} height={220} />
          <p>Mit dem anderen Gerät scannen. Der Code gibt vollen Zugriff auf die Listen.</p>
          <button type="button" className={styles.inviteButton} onClick={() => void navigator.clipboard.writeText(pairLink())}>
            Kopplungslink kopieren
          </button>
        </>
      )}
      <details>
        <summary>TURN-Server (nur falls die direkte Verbindung scheitert)</summary>
        <form onSubmit={submitTurn}>
          <input aria-label="TURN-Adresse" placeholder="turn:host:3478" value={turn.url} onChange={(e) => setTurn({ ...turn, url: e.target.value })} />
          <input aria-label="TURN-Benutzer" placeholder="Benutzer" value={turn.user} onChange={(e) => setTurn({ ...turn, user: e.target.value })} />
          <input aria-label="TURN-Passwort" placeholder="Passwort" type="password" value={turn.password} onChange={(e) => setTurn({ ...turn, password: e.target.value })} />
          <button type="submit" className={styles.inviteButton}>Speichern</button>
        </form>
      </details>
    </div>
  )
}
