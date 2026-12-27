/**
 * Gruppe tab (SPEC §7 inviter/approver side): members and roles from the
 * control chain, the two invite actions ("ein weiteres Gerät von mir
 * hinzufügen" for every member, "Jemanden einladen" for owner/admin), the
 * invite as QR code / copyable link / Web Share target, and pending join
 * requests with the 4-character confirmation code and manual approval.
 */

import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import QRCode from 'qrcode'
import { useGroup } from './useGroup'
import { confirmationCode } from '../../sync/join'
import { shortId } from '../../ui/ids'
import { useLocalList } from '../lists/useLocalList'
import SyncCard from './SyncCard'

const ROLE_LABELS: Record<'owner' | 'admin' | 'member', string> = {
  owner: 'Inhaber',
  admin: 'Admin',
  member: 'Mitglied',
}

/**
 * In-place name editor (user feedback): the name itself becomes the input
 * (Enter or blur saves, Escape cancels) instead of a separate text row.
 */
function InlineEditableName(props: {
  /** The stored name; null when not set yet. */
  raw: string | null
  /** Shown instead of the name when it is not set (non-editing state only). */
  fallback?: string
  /** Formats the non-editing display (e.g. quoted device names). */
  formatValue?: (name: string) => string
  editing: boolean
  canEdit: boolean
  onEdit(): void
  onSave(name: string): void
  onCancel(): void
  className?: string
}): ReactElement {
  const [draft, setDraft] = useState(props.raw ?? '')
  useEffect(() => {
    if (props.editing) setDraft(props.raw ?? '')
  }, [props.editing, props.raw])

  if (!props.editing) {
    const display = props.raw === null
      ? (props.fallback ?? '')
      : (props.formatValue !== undefined ? props.formatValue(props.raw) : props.raw)
    return <span className={props.className}>{display}</span>
  }
  return (
    <input
      className="w-36 rounded-lg border-b-2 border-primary bg-transparent px-1 font-medium text-ink outline-none"
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') props.onSave(draft)
        if (event.key === 'Escape') props.onCancel()
      }}
      onBlur={() => props.onSave(draft)}
      aria-label="Neuer Name"
      placeholder="Name"
      autoFocus
    />
  )
}

export default function GroupView(): ReactElement {
  const group = useGroup()
  const listController = useLocalList()
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copyMessage, setCopyMessage] = useState<string | null>(null)
  const [renameTarget, setRenameTarget] = useState<string | null>(null)

  const copyGroupId = async (): Promise<void> => {
    if (group.groupId === null) return
    try {
      await navigator.clipboard.writeText(group.groupId)
      setCopyMessage('Gruppenkennung kopiert.')
    } catch {
      setCopyMessage('Kopieren nicht möglich.')
    }
  }
  const canShare = typeof navigator !== 'undefined' && navigator.share !== undefined

  useEffect(() => {
    let cancelled = false
    if (group.invite === null) {
      setQrDataUrl(null)
      return
    }
    QRCode.toDataURL(group.invite.link, { margin: 1, width: 220 })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl)
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null)
      })
    return () => {
      cancelled = true
    }
  }, [group.invite])

  const copyInviteLink = async (): Promise<void> => {
    if (group.invite === null) return
    try {
      await navigator.clipboard.writeText(group.invite.link)
      setCopyMessage('Link kopiert.')
    } catch {
      setCopyMessage('Kopieren nicht möglich.')
    }
  }

  const shareInviteLink = async (): Promise<void> => {
    if (group.invite === null) return
    try {
      await navigator.share({
        title: 'Einkaufszettel3000 Einladung',
        text: 'Ich lade dich zu meiner Einkaufsliste ein.',
        url: group.invite.link,
      })
    } catch {
      // The user cancelled the share sheet or sharing is unavailable.
    }
  }

  const deviceNameFor = (devicePub: string): string | null =>
    listController.state?.deviceNames[devicePub] ?? null

  return (
    <section className="flex flex-col gap-4" aria-label="Gruppe">
      <h2 className="text-lg font-bold">Gruppe</h2>
      <SyncCard />
      {group.error !== null && <p className="font-semibold text-danger" role="alert">{group.error}</p>}
      {group.statusMessage !== null && <p className="text-sm font-semibold text-success" role="status">{group.statusMessage}</p>}
      {group.hasLegacyData && (
        <div className="card flex flex-col gap-2 p-4">
          <span className="text-sm font-semibold">Daten von vor der Gruppenumstellung gefunden</span>
          <p className="text-sm text-ink-muted">
            Es existieren noch Einkaufsdaten aus der Zeit vor den Gruppenschlüsseln. Sie gehören zu keiner Gruppe mehr und können gelöscht werden.
          </p>
          <button type="button" className="btn btn-secondary-danger self-start" onClick={() => void group.deleteLegacyData()}>
            Alte Daten löschen
          </button>
        </div>
      )}
      {group.loading ? (
        <p className="text-sm text-ink-muted">Lädt …</p>
      ) : (
        <>
          <div className="card p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold tracking-wide text-ink-muted">{group.groupName ?? 'Gruppe'}</span>
              {group.groupId !== null && (
                <button
                  type="button"
                  className="font-mono text-xs text-ink-muted transition-colors hover:text-ink"
                  title="Gruppenkennung kopieren"
                  onClick={() => void copyGroupId()}
                >
                  {shortId(group.groupId)}
                </button>
              )}
            </div>
            <ul className="mt-2 flex flex-col">
              {group.members.map((member) => {
                const memberDevices = group.devices.filter((device) => device.memberId === member.memberId)
                const isOwnMember = memberDevices.some((device) => device.devicePub === group.ownDevicePub)
                const creationDevice = memberDevices[0]?.devicePub ?? null
                const profileName = listController.state?.profiles[member.memberId]?.name ?? null
                const editingMember = isOwnMember && renameTarget === `member:${member.memberId}`
                return (
                  <li key={member.memberId} className="py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <InlineEditableName
                        raw={profileName ?? member.name ?? null}
                        fallback="Unbekannter"
                        editing={editingMember}
                        canEdit={isOwnMember}
                        onEdit={() => setRenameTarget(`member:${member.memberId}`)}
                        onSave={(name) => {
                          void listController.setProfileName(member.memberId, name)
                          setRenameTarget(null)
                        }}
                        onCancel={() => setRenameTarget(null)}
                        className="font-medium"
                      />
                      {creationDevice !== null && (
                        <span className="text-sm font-mono text-ink-muted">({shortId(creationDevice)})</span>
                      )}
                      {isOwnMember && <span className="text-sm text-ink-muted">(dieser Nutzer)</span>}
                      {isOwnMember && !editingMember && (
                        <button
                          type="button"
                          className="inline-flex size-8 items-center justify-center rounded-lg text-sm text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
                          aria-label="Namen ändern"
                          title="Namen ändern"
                          onClick={() => setRenameTarget(`member:${member.memberId}`)}
                        >
                          ✏️
                        </button>
                      )}
                      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">{ROLE_LABELS[member.role]}</span>
                    </div>
                    <ul className="ml-4 mt-1 flex flex-col gap-1">
                      {memberDevices.map((device) => {
                        const isOwnDevice = device.devicePub === group.ownDevicePub
                        const editingDevice = isOwnDevice && renameTarget === `device:${device.devicePub}`
                        return (
                          <li key={device.devicePub} className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                            <InlineEditableName
                              raw={deviceNameFor(device.devicePub)}
                              formatValue={(name) => `„${name}“`}
                              editing={editingDevice}
                              canEdit={isOwnDevice}
                              onEdit={() => setRenameTarget(`device:${device.devicePub}`)}
                              onSave={(name) => {
                                void listController.renameDevice(name)
                                setRenameTarget(null)
                              }}
                              onCancel={() => setRenameTarget(null)}
                              className={isOwnDevice ? 'font-semibold text-ink' : undefined}
                            />
                            <span className="font-mono text-ink-muted">{shortId(device.devicePub)}</span>
                            {isOwnDevice && <span>(dieses Gerät)</span>}
                            {isOwnDevice && !editingDevice && (
                              <button
                                type="button"
                                className="inline-flex size-7 items-center justify-center rounded-lg text-xs text-ink-muted transition-colors hover:bg-primary-soft hover:text-ink"
                                aria-label="Gerätenamen ändern"
                                title="Gerätenamen ändern"
                                onClick={() => setRenameTarget(`device:${device.devicePub}`)}
                              >
                                ✏️
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="card p-4">
            <span className="text-sm font-semibold tracking-wide text-ink-muted">Einladungen</span>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={group.creatingInvite}
                onClick={() => void group.createInviteLink('device')}
              >
                ein weiteres Gerät von mir hinzufügen
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={group.creatingInvite || !group.canInvitePersons}
                title={group.canInvitePersons ? undefined : 'Nur Inhaber und Admins können Personen einladen.'}
                onClick={() => void group.createInviteLink('person')}
              >
                Jemanden einladen
              </button>
            </div>
            {group.invite !== null && (
              <div className="mt-3 flex flex-col gap-2">
                {qrDataUrl !== null && <img className="mx-auto block rounded-2xl border border-line" src={qrDataUrl} alt="Einladungs-QR-Code" width={220} height={220} />}
                <p className="break-all rounded-xl bg-canvas p-2 text-xs text-ink-muted">{group.invite.link}</p>
                <div className="flex gap-2">
                  <button type="button" className="btn btn-secondary flex-1" onClick={() => void copyInviteLink()}>Link kopieren</button>
                  {canShare && (
                    <button type="button" className="btn btn-secondary flex-1" onClick={() => void shareInviteLink()}>Teilen</button>
                  )}
                </div>
                {copyMessage !== null && <p className="text-sm font-semibold text-success" role="status">{copyMessage}</p>}
                {group.inviteStatusMessage !== null && <p className="text-sm font-semibold text-success" role="status">{group.inviteStatusMessage}</p>}
              </div>
            )}
          </div>

          <div className="card p-4">
            <span className="text-sm font-semibold tracking-wide text-ink-muted">Beitrittsgesuche</span>
            {group.joinStatusMessage !== null && <p className="text-sm font-semibold text-success" role="status">{group.joinStatusMessage}</p>}
            {group.pendingJoinRequests.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">Keine offenen Beitrittsgesuche.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {group.pendingJoinRequests.map((request) => (
                  <li key={request.requestId} className="rounded-xl border border-line p-3">
                    <p className="block">
                      {request.kind === 'person'
                        ? `${request.name ?? 'Unbekannter'} möchte beitreten.`
                        : `Ein Gerät namens „${request.deviceName}“ möchte beitreten.`}
                      {' '}Lass dir von der Person ihren Bestätigungs-Code zeigen; er sollte wie folgt sein:{' '}
                      <strong className="font-mono tracking-[0.2em] text-primary">{confirmationCode(request.joinerPublicKey)}</strong>.
                      Wenn nicht, handelt es sich um jemand anderen!
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button type="button" className="btn btn-primary flex-1" onClick={() => void group.approveRequest(request)}>Annehmen</button>
                      <button type="button" className="btn btn-secondary-danger flex-1" onClick={() => void group.rejectRequest(request)}>Ablehnen</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
