/*
 * Technik view (SPEC section 8.9): real sync status instead of local reloads.
 *
 * Shows per group: peers, connection path, relays and their socket state,
 * device public key, epoch, ops per type, pending ops, database size
 * (storage estimate and row count), persistent-storage state, real last sync
 * time, app version and commit hash. Buttons: Neu verbinden, Jetzt
 * synchronisieren, Diagnose kopieren (without secrets).
 */

import { useCallback, useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { getSyncStatus, reconnectSync, subscribeSyncStatus, syncNow } from '../../sync/syncController'
import type { LiveSyncStatus, RelaySocketState } from '../../sync/liveSync'
import { useLocalList } from '../lists/useLocalList'
import styles from './technik.module.css'

const RELAY_STATE_LABELS: Record<RelaySocketState, string> = {
  connecting: 'verbindet',
  open: 'verbunden',
  closing: 'trennt',
  closed: 'getrennt',
}

/** German label for the real last sync time (SPEC §8.9). */
export function formatLastSync(lastSyncAt: number | null): string {
  return lastSyncAt === null ? 'nie' : new Date(lastSyncAt).toLocaleString('de-DE')
}

export function formatBytes(usageBytes: number | null): string {
  return usageBytes === null ? 'unbekannt' : `${Math.round(usageBytes / 1024)} KB`
}

export function persistStateLabel(persisted: boolean | null): string {
  if (persisted === null) return 'nicht unterstützt'
  return persisted ? 'ja' : 'nein'
}

/** Shortened device public key for display (never a secret, SPEC §8.9). */
export function shortDeviceKey(devicePub: string | null): string {
  return devicePub === null ? 'unbekannt' : devicePub.slice(0, 8) + '…'
}

export function peerLabel(devicePub: string | null, deviceName: string | null): string {
  if (devicePub === null) return 'Unbekanntes Gerät'
  return deviceName ?? shortDeviceKey(devicePub)
}

export interface DiagnosticsInput {
  appVersion: string
  commitHash: string
  devicePublicKey: string | null
  deviceNames: Record<string, string>
  group: string
  epoch: string
  status: LiveSyncStatus
  opsPerType: Record<string, number>
  totalOps: number
  pendingOps: number
  usageBytes: number | null
  persisted: boolean | null
}

/** Diagnostic report for the clipboard; contains no secrets (SPEC §8.9). */
export function buildDiagnostics(input: DiagnosticsInput): string {
  const connectedDevices = [
    `Dieses Gerät: ${shortDeviceKey(input.devicePublicKey)}`,
    ...input.status.peerDevices.map((peer) =>
      `Verbunden: ${peerLabel(peer.devicePub, peer.devicePub === null ? null : input.deviceNames[peer.devicePub] ?? null)}`),
  ]
  const lines = [
    'Einkaufszettel3000 Diagnose',
    `App-Version: ${input.appVersion}`,
    `Commit: ${input.commitHash}`,
    `Geräteschlüssel: ${input.devicePublicKey ?? 'unbekannt'}`,
    `Gruppe: ${input.group}`,
    `Epoche: ${input.epoch}`,
    `Verbundene Geräte: ${input.status.peers + 1} (inkl. dieses Geräts)`,
    ...connectedDevices,
    `Verbindungsweg: ${input.status.path ?? 'unbekannt'}`,
    `Relais: ${input.status.relayStates.length === 0
      ? 'keine'
      : input.status.relayStates.map((relay) => `${relay.url} (${RELAY_STATE_LABELS[relay.state]})`).join(', ')}`,
    `Letzte Synchronisierung: ${formatLastSync(input.status.lastSyncAt)}`,
    `Ops insgesamt: ${input.totalOps}`,
    ...Object.entries(input.opsPerType).map(([type, count]) => `Op ${type}: ${count}`),
    `Offene Chat-Vorgänge: ${input.pendingOps}`,
    `Datenbankgröße: ${formatBytes(input.usageBytes)} (${input.totalOps} Zeilen)`,
    `Persistenter Speicher: ${persistStateLabel(input.persisted)}`,
  ]
  return lines.join('\n')
}

export default function TechnikView(): ReactElement {
  const controller = useLocalList()
  const [devicePub, setDevicePub] = useState<string | null>(null)
  const [pendingOps, setPendingOps] = useState<number>(0)
  const [opsCount, setOpsCount] = useState<Record<string, number>>({})
  const [dbRows, setDbRows] = useState<number>(0)
  const [usageBytes, setUsageBytes] = useState<number | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [status, setStatus] = useState<LiveSyncStatus>(() => getSyncStatus())
  const [diagnosticsMessage, setDiagnosticsMessage] = useState<string | null>(null)

  useEffect(() => subscribeSyncStatus(setStatus), [])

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
      if (navigator.storage?.estimate !== undefined) {
        const estimate = await navigator.storage.estimate()
        if (!cancelled) setUsageBytes(estimate.usage ?? null)
      }
      if (navigator.storage?.persisted !== undefined) {
        const isPersisted = await navigator.storage.persisted()
        if (!cancelled) setPersisted(isPersisted)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [controller])

  const copyDiagnostics = useCallback(async () => {
    const text = buildDiagnostics({
      appVersion: __APP_VERSION__,
      commitHash: __COMMIT_HASH__,
      devicePublicKey: devicePub,
      deviceNames: controller.state?.deviceNames ?? {},
      group: 'temporär (Standardgruppe)',
      epoch: '–',
      status,
      opsPerType: opsCount,
      totalOps: dbRows,
      pendingOps,
      usageBytes,
      persisted,
    })
    try {
      await navigator.clipboard.writeText(text)
      setDiagnosticsMessage('Diagnose kopiert.')
    } catch {
      setDiagnosticsMessage('Kopieren nicht möglich.')
    }
  }, [devicePub, controller, status, opsCount, dbRows, pendingOps, usageBytes, persisted])

  return (
    <section className={styles.technikSection}>
      <h2 className={styles.technikTitle}>Technik</h2>
      <dl className={styles.technikList}>
        <div>
          <dt>Verbundene Geräte (inkl. dieses Geräts)</dt>
          <dd>
            <span data-testid="peer-count">{status.peers + 1}</span>
            <span className={styles.peerList} data-testid="peer-list">
              <span className={styles.peerRow}>Dieses Gerät ({shortDeviceKey(devicePub)})</span>
              {status.peerDevices.map((peer) => (
                <span key={peer.peerId} className={styles.peerRow}>
                  {peerLabel(peer.devicePub, peer.devicePub === null ? null : controller.state?.deviceNames[peer.devicePub] ?? null)}
                </span>
              ))}
            </span>
          </dd>
        </div>
        <div>
          <dt>Verbindungsweg</dt>
          <dd data-testid="connection-path">{status.path ?? 'unbekannt'}</dd>
        </div>
        <div>
          <dt>Relais</dt>
          <dd data-testid="relay-states">
            {status.relayStates.length === 0
              ? 'keine'
              : status.relayStates.map((relay) => (
                <span key={relay.url} className={styles.relayRow}>
                  {relay.url}: {RELAY_STATE_LABELS[relay.state]}
                </span>
              ))}
          </dd>
        </div>
        <div>
          <dt>Letzte Synchronisierung</dt>
          <dd data-testid="last-sync">{formatLastSync(status.lastSyncAt)}</dd>
        </div>
        <div>
          <dt>Geräteschlüssel</dt>
          <dd data-testid="device-key">{shortDeviceKey(devicePub)}</dd>
        </div>
        <div>
          <dt>Gruppe</dt>
          <dd>temporär (Standardgruppe)</dd>
        </div>
        <div>
          <dt>Epoche</dt>
          <dd>–</dd>
        </div>
        <div>
          <dt>Ops insgesamt</dt>
          <dd data-testid="ops-total">{dbRows}</dd>
        </div>
        {Object.entries(opsCount).map(([type, count]) => (
          <div key={type}>
            <dt>Op {type}</dt>
            <dd>{count}</dd>
          </div>
        ))}
        <div>
          <dt>Offene Chat-Vorgänge</dt>
          <dd>{pendingOps}</dd>
        </div>
        <div>
          <dt>Datenbankgröße</dt>
          <dd data-testid="db-size">{formatBytes(usageBytes)} ({dbRows} Zeilen)</dd>
        </div>
        <div>
          <dt>Persistenter Speicher</dt>
          <dd data-testid="persist-state">{persistStateLabel(persisted)}</dd>
        </div>
        <div>
          <dt>App-Version</dt>
          <dd data-testid="app-version">{__APP_VERSION__}</dd>
        </div>
        <div>
          <dt>Commit</dt>
          <dd data-testid="commit-hash">{__COMMIT_HASH__}</dd>
        </div>
      </dl>
      {status.error !== null && <p role="alert">{status.error}</p>}
      <div className={styles.technikButtons}>
        <button type="button" onClick={() => void reconnectSync()}>Neu verbinden</button>
        <button type="button" onClick={() => void syncNow()}>Jetzt synchronisieren</button>
        <button type="button" onClick={() => void copyDiagnostics()}>Diagnose kopieren</button>
      </div>
      {diagnosticsMessage !== null && <p role="status">{diagnosticsMessage}</p>}
    </section>
  )
}
