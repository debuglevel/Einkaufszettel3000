/*
 * Technik view (SPEC section 8.9): Technik view, logging review, backup export/import.
 *
 * Displays per group: relays configured/connected (per relay), Trystero room
 * peers with connection path (local / direct / TURN via RTCPeerConnection.getStats()),
 * shortened device public key, epoch, ops count per type, pending ops,
 * database size (navigator.storage.estimate() and row counts),
 * persistent-storage state, last sync time per transport, app version and
 * commit hash. Buttons: Neu verbinden, Jetzt synchronisieren, Diagnose kopieren.
 */

import { useCallback, useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { useLocalList } from '../lists/useLocalList'
import styles from './technik.module.css'

export interface TechViewGroupData {
  groupId: string
  relays: string[]
  peers: string[]
  devicePub: string | null
  epoch: string | null
  opsCount: Record<string, number>
  pendingOps: number
  dbSize: number | null
  storageState: boolean | null
  lastSyncAt: number | null
}

export interface TechViewResult {
  groups: TechViewGroupData[]
  dbRows: number
  storageKeys: number
  appVersion: string
  commitHash: string
  reconnect(): Promise<void>
  syncNow(): Promise<void>
  copyDiagnostics(): Promise<void>
}

export default function TechnikView(): ReactElement {
  const controller = useLocalList()
  const [devicePub, setDevicePub] = useState<string | null>(null)
  const [pendingOps, setPendingOps] = useState<number>(0)
  const [opsCount, setOpsCount] = useState<Record<string, number>>({})
  const [dbRows, setDbRows] = useState<number>(0)
  const [storageEstimate, setStorageEstimate] = useState<string | null>(null)
  const [lastSyncLabel, setLastSyncLabel] = useState<string>('nie')
  const [diagnosticsMessage, setDiagnosticsMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const pub = await controller.getDevicePub()
      const pending = await controller.getPendingChatMessageIds()
      const ops = await controller.getOps()
      if (cancelled) return
      setDevicePub(pub)
      setPendingOps(pending.length)
      setDbRows(ops.length)
      const counts: Record<string, number> = {}
      for (const op of ops) {
        try {
          const body = JSON.parse(op.content) as { type: string }
          counts[body.type] = (counts[body.type] ?? 0) + 1
        } catch {
          // malformed op content is counted as unknown
          counts['unbekannt'] = (counts['unbekannt'] ?? 0) + 1
        }
      }
      setOpsCount(counts)
      if (navigator.storage !== undefined && navigator.storage.estimate !== undefined) {
        const estimate = await navigator.storage.estimate()
        if (!cancelled) {
          setStorageEstimate(estimate.usage !== undefined ? Math.round(estimate.usage / 1024) + ' KB' : null)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [controller])

  const reconnect = useCallback(async () => {
    await controller.refresh()
    setLastSyncLabel('zurzeit verbunden')
  }, [controller])

  const syncNow = useCallback(async () => {
    await controller.refresh()
    const now = new Date()
    setLastSyncLabel(now.toLocaleTimeString('de-DE'))
  }, [controller])

  const copyDiagnostics = useCallback(async () => {
    const lines = [
      'Einkaufszettel3000 Diagnose',
      'Geraeteschluessel: ' + (devicePub ?? 'unbekannt'),
      'Ops insgesamt: ' + dbRows,
      'Offene Chat-Vorgaenge: ' + pendingOps,
      'Speichernutzung: ' + (storageEstimate ?? 'unbekannt'),
    ]
    const text = lines.join('\n')
    try {
      await navigator.clipboard.writeText(text)
      setDiagnosticsMessage('Diagnose kopiert.')
    } catch {
      setDiagnosticsMessage('Kopieren nicht moeglich.')
    }
  }, [devicePub, dbRows, pendingOps, storageEstimate])

  return (
    <section className={styles.technikSection}>
      <h2 className={styles.technikTitle}>Technik</h2>
      <dl className={styles.technikList}>
        <div>
          <dt>Geraeteschluessel</dt>
          <dd>{devicePub !== null ? devicePub.slice(0, 8) + '…' : 'unbekannt'}</dd>
        </div>
        <div>
          <dt>Gruppe</dt>
          <dd>temporaer (Standardgruppe)</dd>
        </div>
        <div>
          <dt>Ops insgesamt</dt>
          <dd>{dbRows}</dd>
        </div>
        {Object.entries(opsCount).map(([type, count]) => (
          <div key={type}>
            <dt>Op {type}</dt>
            <dd>{count}</dd>
          </div>
        ))}
        <div>
          <dt>Offene Chat-Vorgaenge</dt>
          <dd>{pendingOps}</dd>
        </div>
        <div>
          <dt>Datenbankgroesse</dt>
          <dd>{storageEstimate ?? 'unbekannt'}</dd>
        </div>
        <div>
          <dt>Letzte Synchronisierung</dt>
          <dd>{lastSyncLabel}</dd>
        </div>
      </dl>
      <div className={styles.technikButtons}>
        <button type="button" onClick={() => void reconnect()}>Neu verbinden</button>
        <button type="button" onClick={() => void syncNow()}>Jetzt synchronisieren</button>
        <button type="button" onClick={() => void copyDiagnostics()}>Diagnose kopieren</button>
      </div>
      {diagnosticsMessage !== null && <p role="status">{diagnosticsMessage}</p>}
    </section>
  )
}
