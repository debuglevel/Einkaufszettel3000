/**
 * Gruppe tab (SPEC §7 inviter/approver side): members and roles from the
 * control chain, the two invite actions ("Mich mit einem weiteren Gerät
 * hinzufügen" for every member, "Jemanden einladen" for owner/admin), the
 * invite as QR code / copyable link / Web Share target, and pending join
 * requests with the 4-character confirmation code and manual approval.
 */

import { useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import QRCode from 'qrcode'
import { useGroup } from './useGroup'
import { useLocalList } from '../lists/useLocalList'
import styles from './group.module.css'
import SyncCard from './SyncCard'

const ROLE_LABELS: Record<'owner' | 'admin' | 'member', string> = {
  owner: 'Inhaber',
  admin: 'Admin',
  member: 'Mitglied',
}

export default function GroupView(): ReactElement {
  const group = useGroup()
  const listController = useLocalList()
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copyMessage, setCopyMessage] = useState<string | null>(null)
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
    <section className={styles.groupSection} aria-label="Gruppe">
      <h2 className={styles.groupTitle}>Gruppe</h2>
      <SyncCard />
      {group.error !== null && <p className={styles.errorMessage} role="alert">{group.error}</p>}
      {group.statusMessage !== null && <p className={styles.statusMessage} role="status">{group.statusMessage}</p>}
      {group.loading ? (
        <p className={styles.sectionTitle}>Lädt …</p>
      ) : (
        <>
          <div className={styles.groupCard}>
            <span className={styles.sectionTitle}>{group.groupName ?? 'Gruppe'}</span>
            <ul className={styles.memberList}>
              {group.members.map((member) => (
                <li key={member.memberId} className={styles.memberRow}>
                  <span className={styles.memberName}>{member.name ?? 'Unbekannter'}</span>
                  <span className={styles.memberRole}>{ROLE_LABELS[member.role]}</span>
                </li>
              ))}
            </ul>
            <ul className={styles.memberList}>
              {group.devices.map((device) => (
                <li key={device.devicePub} className={styles.deviceRow}>
                  <span>{deviceNameFor(device.devicePub) ?? `${device.devicePub.slice(0, 8)}…`}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.groupCard}>
            <span className={styles.sectionTitle}>Teilen</span>
            <div className={styles.inviteButtons}>
              <button
                type="button"
                className={styles.inviteButton}
                disabled={group.creatingInvite}
                onClick={() => void group.createInviteLink('device')}
              >
                Mich mit einem weiteren Gerät hinzufügen
              </button>
              <button
                type="button"
                className={styles.inviteButton}
                disabled={group.creatingInvite || !group.canInvitePersons}
                title={group.canInvitePersons ? undefined : 'Nur Inhaber und Admins können Personen einladen.'}
                onClick={() => void group.createInviteLink('person')}
              >
                Jemanden einladen
              </button>
            </div>
            {group.invite !== null && (
              <div className={styles.groupCard}>
                {qrDataUrl !== null && <img className={styles.qrImage} src={qrDataUrl} alt="Einladungs-QR-Code" width={220} height={220} />}
                <p className={styles.inviteLink}>{group.invite.link}</p>
                <div className={styles.inviteButtons}>
                  <button type="button" className={styles.inviteButton} onClick={() => void copyInviteLink()}>Link kopieren</button>
                  {canShare && (
                    <button type="button" className={styles.inviteButton} onClick={() => void shareInviteLink()}>Teilen</button>
                  )}
                </div>
                {copyMessage !== null && <p className={styles.statusMessage} role="status">{copyMessage}</p>}
              </div>
            )}
          </div>

          <div className={styles.groupCard}>
            <span className={styles.sectionTitle}>Beitrittsgesuche</span>
            {group.pendingJoinRequests.length === 0 ? (
              <p className={styles.deviceRow}>Keine offenen Beitrittsgesuche.</p>
            ) : (
              <ul className={styles.requestList}>
                {group.pendingJoinRequests.map((request) => (
                  <li key={request.requestId} className={styles.requestRow}>
                    <span>
                      {request.kind === 'person'
                        ? `${request.name ?? 'Unbekannter'} möchte beitreten`
                        : `Ein weiteres Gerät (${request.deviceName}) möchte beitreten`}
                    </span>
                    <span className={styles.requestCode}>{`Bestätigungscode: ${request.code}`}</span>
                    <div className={styles.requestButtons}>
                      <button type="button" className={styles.acceptButton} onClick={() => void group.approveRequest(request.requestId)}>Annehmen</button>
                      <button type="button" className={styles.rejectButton} onClick={() => void group.rejectRequest(request.requestId)}>Ablehnen</button>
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
