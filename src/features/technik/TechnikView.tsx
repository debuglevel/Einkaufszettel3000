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
import { getLogEntries, subscribeToLogEntries } from '../../lib/createLogger'
import type { LogEntry, LogLevel } from '../../lib/createLogger'
import type { LiveSyncStatus, RelaySocketState } from '../../sync/liveSync'
import { useLocalList } from '../lists/useLocalList'
import { loadControlChain } from '../../sync/groupContext'
import { getAppDatabase } from '../../data/appDatabase'
import { removeThisDeviceAndWipe } from '../../sync/leave'
import { shortId } from '../../ui/ids'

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

/** Shortened device public key for display: 4 characters, no ellipsis (SPEC §8.9). */
export function shortDeviceKey(devicePub: string | null): string {
  return devicePub === null ? 'unbekannt' : devicePub.slice(0, 4)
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
    `(dieses Gerät) ${shortDeviceKey(input.devicePublicKey)}`,
    ...input.status.peerDevices.map((peer) =>
      `Verbunden: ${peerLabel(peer.devicePub, peer.devicePub === null ? null : input.deviceNames[peer.devicePub] ?? null)}`),
  ]
  const lines = [
    'Einkaufszettel3000 Diagnose',
    `App-Version: ${input.appVersion}`,
    `git-Commit: ${input.commitHash}`,
    `Geräte-ID: ${input.devicePublicKey ?? 'unbekannt'}`,
    `Gruppe: ${input.group}`,
    `Epoche: ${input.epoch}`,
    `Verbundene Geräte: ${input.status.peers + 1}`,
    ...connectedDevices,
    `Verbindungsweg: ${input.status.path ?? 'unbekannt'}`,
    `Relays: ${input.status.relayStates.length === 0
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


const LOG_LEVEL_SEVERITY: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
}

const LOG_LEVEL_CLASSES: Record<LogLevel, string> = {
  debug: 'text-ink-muted',
  info: 'text-primary',
  warn: 'text-warn',
  error: 'text-danger',
}

/** Timestamp as HH:MM:SS.mmm for log correlation. */
export function formatLogTime(timestampMs: number): string {
  const date = new Date(timestampMs)
  const padded = (value: number, width = 2): string => String(value).padStart(width, '0')
  return `${padded(date.getHours())}:${padded(date.getMinutes())}:${padded(date.getSeconds())}.${padded(date.getMilliseconds(), 3)}`
}

/** Copy output for the log section; contains only logged entries (SPEC §13). */
export function buildLogCopy(entries: readonly LogEntry[]): string {
  return entries
    .map((entry) => `${formatLogTime(entry.timestampMs)} [${entry.level.toUpperCase()}] [${entry.namespace}] ${entry.message}`)
    .join('\n')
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
  const [logEntries, setLogEntries] = useState<LogEntry[]>(() => getLogEntries())
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | LogLevel>('all')
  const [logMessage, setLogMessage] = useState<string | null>(null)
  const [groupId, setGroupId] = useState<string | null>(null)
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false)
  const [leaveBusy, setLeaveBusy] = useState(false)
  const [leaveError, setLeaveError] = useState<string | null>(null)
  const [epoch, setEpoch] = useState<number | null>(null)

  const handleLeave = useCallback(async (): Promise<void> => {
    setLeaveBusy(true)
    setLeaveError(null)
    try {
      await removeThisDeviceAndWipe()
      // On success the page reloads with wiped data; this line is not reached.
    } catch (cause) {
      setLeaveError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
      setLeaveBusy(false)
      setConfirmLeaveOpen(false)
    }
  }, [])

  useEffect(() => subscribeSyncStatus(setStatus), [])

  // Keeps the on-screen log live while the Technik view is open.
  useEffect(() => subscribeToLogEntries(() => setLogEntries(getLogEntries())), [])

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
      const chain = await loadControlChain(getAppDatabase())
      if (!cancelled) {
        setGroupId(chain.groupId)
        setEpoch(chain.state.epoch)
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
      group: groupId === null ? 'keine Gruppe' : shortId(groupId),
      epoch: epoch === null ? '–' : String(epoch),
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


  const filteredLogEntries = logEntries.filter(
    (entry) => logLevelFilter === 'all' || LOG_LEVEL_SEVERITY[entry.level] >= LOG_LEVEL_SEVERITY[logLevelFilter],
  )

  const copyLog = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(buildLogCopy(filteredLogEntries))
      setLogMessage('Log kopiert.')
    } catch {
      setLogMessage('Kopieren nicht möglich.')
    }
  }, [filteredLogEntries])

  return (
    <section className="flex flex-col gap-3 sm:gap-4">
      <h2 className="text-lg font-bold">Technik</h2>
      <dl className="card divide-y divide-line px-4">
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Verbundene Geräte</dt>
          <dd className="text-right">
            <span data-testid="peer-count">{status.peers + 1}</span>
            <span className="mt-1 block" data-testid="peer-list">
              <span className="block break-all">
                (dieses Gerät) <span className="font-mono text-ink-muted">{shortDeviceKey(devicePub)}</span>
              </span>
              {status.peerDevices.map((peer) => (
                <span key={peer.peerId} className="block break-all">
                  {peerLabel(peer.devicePub, peer.devicePub === null ? null : controller.state?.deviceNames[peer.devicePub] ?? null)}
                </span>
              ))}
            </span>
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Verbindungsweg</dt>
          <dd data-testid="connection-path">{status.path ?? 'unbekannt'}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Relays</dt>
          <dd className="text-right" data-testid="relay-states">
            {status.relayStates.length === 0
              ? 'keine'
              : status.relayStates.map((relay) => (
                <span key={relay.url} className="block break-all">
                  {relay.url}: {RELAY_STATE_LABELS[relay.state]}
                </span>
              ))}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Letzte Synchronisierung</dt>
          <dd data-testid="last-sync">{formatLastSync(status.lastSyncAt)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Geräte-ID</dt>
          <dd className="font-mono text-ink-muted" data-testid="device-key">{shortDeviceKey(devicePub)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Gruppe</dt>
          <dd className="text-right font-mono text-ink-muted" data-testid="group-id" title={groupId ?? undefined}>{shortId(groupId)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Epoche</dt>
          <dd className="text-right" data-testid="group-epoch">{epoch === null ? '–' : epoch}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Ops insgesamt</dt>
          <dd data-testid="ops-total">{dbRows}</dd>
        </div>
        {Object.entries(opsCount).map(([type, count]) => (
          <div key={type}>
            <dt className="shrink-0 font-medium text-ink-muted">Op {type}</dt>
            <dd className="text-right">{count}</dd>
          </div>
        ))}
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Offene Chat-Vorgänge</dt>
          <dd className="text-right">{pendingOps}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Datenbankgröße</dt>
          <dd data-testid="db-size">{formatBytes(usageBytes)} ({dbRows} Zeilen)</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">Persistenter Speicher</dt>
          <dd data-testid="persist-state">{persistStateLabel(persisted)}</dd>
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-4 border-t-2 border-line py-2 pt-3">
          <dt className="shrink-0 font-medium text-ink-muted">App-Version</dt>
          <dd data-testid="app-version">{__APP_VERSION__}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 font-medium text-ink-muted">git-Commit</dt>
          <dd data-testid="commit-hash">{__COMMIT_HASH__}</dd>
        </div>
      </dl>
      {status.error !== null && <p className="font-semibold text-danger" role="alert">{status.error}</p>}
      <div className="flex gap-2">
        <button type="button" className="btn btn-secondary flex-1" onClick={() => void reconnectSync()}>Neu verbinden</button>
        <button type="button" className="btn btn-primary flex-1" onClick={() => void syncNow()}>Jetzt synchronisieren</button>
        <button type="button" className="btn btn-secondary flex-1" onClick={() => void copyDiagnostics()}>Diagnose kopieren</button>
      </div>
      {diagnosticsMessage !== null && <p className="text-sm font-semibold text-success" role="status">{diagnosticsMessage}</p>}

      <section className="card p-4" data-testid="leave-section">
        <span className="text-sm font-semibold tracking-wide text-danger">Gefahrenzone</span>
        <p className="mt-1 text-sm text-ink-muted">
          Dieses Gerät wird aus der Gruppe entfernt und alle Daten auf diesem Gerät werden gelöscht.
          Andere Geräte behalten alles; ein erneuter Beitritt ist über eine neue Einladung möglich.
        </p>
        {leaveError !== null && <p className="mt-2 font-semibold text-danger" role="alert">{leaveError}</p>}
        <button
          type="button"
          className="btn btn-secondary-danger mt-3 w-full"
          data-testid="leave-button"
          disabled={leaveBusy}
          onClick={() => setConfirmLeaveOpen(true)}
        >
          Gerät abmelden und Daten löschen
        </button>
      </section>

      <details className="card p-4" data-testid="log-section">
        <summary className="cursor-pointer font-semibold">Log ({logEntries.length})</summary>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            className="field w-auto"
            value={logLevelFilter}
            onChange={(event) => setLogLevelFilter(event.target.value as 'all' | LogLevel)}
            aria-label="Log-Stufe filtern"
          >
            <option value="all">Alle Stufen</option>
            <option value="info">Ab Info</option>
            <option value="warn">Ab Warnung</option>
            <option value="error">Nur Fehler</option>
          </select>
          <button type="button" className="btn btn-secondary ml-auto" onClick={() => void copyLog()}>Log kopieren</button>
        </div>
        <ul className="mt-2 max-h-72 overflow-y-auto font-mono text-xs leading-relaxed">
          {filteredLogEntries.map((entry, index) => (
            <li key={`${entry.timestampMs}-${index}`} className="break-all border-b border-line py-1 last:border-0">
              <span className="text-ink-muted">{formatLogTime(entry.timestampMs)}</span>{' '}
              <span className={LOG_LEVEL_CLASSES[entry.level]}>{entry.level.toUpperCase()}</span>{' '}
              <span className="font-semibold">[{entry.namespace}]</span>{' '}
              {entry.message}
            </li>
          ))}
        </ul>
        {logMessage !== null && <p className="mt-2 text-sm font-semibold text-success" role="status">{logMessage}</p>}
      </details>

      {confirmLeaveOpen ? (
        <div className="overlay items-center p-4" role="dialog" aria-label="Abmelden bestätigen">
          <div className="card w-full max-w-sm p-4 text-center">
            <h4 className="text-base font-bold">Endgültig abmelden?</h4>
            <p className="mt-2 text-sm text-ink-muted">
              Das Gerät wird aus der Gruppe entfernt und alle Daten auf diesem Gerät werden gelöscht.
              Das kann nicht rückgängig gemacht werden.
            </p>
            {leaveBusy && <p className="mt-2 text-sm text-ink-muted" role="status">Abmelden wird gesendet…</p>}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                className="btn btn-secondary-danger w-full"
                data-testid="leave-confirm"
                disabled={leaveBusy}
                onClick={() => void handleLeave()}
              >
                Endgültig abmelden
              </button>
              <button type="button" className="btn btn-secondary w-full" onClick={() => setConfirmLeaveOpen(false)}>
                Abbrechen
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
