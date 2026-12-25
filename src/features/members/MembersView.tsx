import type { ReactElement } from 'react'
import styles from './members.module.css'
import { parseAvatar } from '../../domain/avatar'
import { isOnline, useDevicePresence } from './useDevicePresence'
import type { DevicePresence } from './useDevicePresence'
import { lastSeenLabel } from '../../domain/presence'

export interface MemberView {
  memberId: string
  name: string | null
  avatar: string | null
  role: string
}

export interface DeviceView {
  devicePub: string
  memberId: string
  name: string | null
  presence: DevicePresence
}

function MemberAvatar({ value }: { value: string | null }): ReactElement {
  const spec = value === null ? null : parseAvatar(value)
  if (spec === null) {
    return <span className={styles.memberAvatar}>❔</span>
  }
  if (spec.kind === 'emoji') {
    return <span className={styles.memberAvatar} style={{ background: spec.color }}>{spec.emoji}</span>
  }
  return <img className={styles.memberAvatar} src={spec.dataUrl} alt="" width={32} height={32} />
}

export default function MembersView({ members, devices }: { members: MemberView[]; devices: DeviceView[] }): ReactElement {
  const devicePresence = useDevicePresence(Object.fromEntries(devices.map((device) => [device.devicePub, device.presence])))
  const nowMs = Date.now()
  return (
    <div>
      {members.map((member) => {
        const memberDevices = devices.filter((device) => device.memberId === member.memberId)
        const memberOnline = memberDevices.some((device) => {
          const presence = devicePresence[device.devicePub] ?? device.presence
          return isOnline(presence, nowMs)
        })
        return (
          <div key={member.memberId} className={styles.memberRow}>
            <MemberAvatar value={member.avatar} />
            <div>
              <span className={styles.memberName}>{member.name ?? 'Unbekannter'}</span>
              <span className={styles.memberRole}>{member.role}</span>
            </div>
            <span className={memberOnline ? styles.labelOnline : styles.labelOffline}>
              {memberOnline ? 'online' : 'offline'}
            </span>
            {memberDevices.map((device) => {
              const presence = devicePresence[device.devicePub] ?? device.presence
              const online = isOnline(presence, nowMs)
              return (
                <div key={device.devicePub} className={styles.deviceRow}>
                  <span className={online ? styles.dotOnline : styles.dotOffline} />
                  <span>{device.name ?? device.devicePub}</span>
                  <span className={online ? styles.labelOnline : styles.labelOffline}>
                    {online ? 'online' : 'offline'}
                  </span>
                  <span className={styles.lastSeen}>{`zuletzt gesehen: ${lastSeenLabel(presence.lastSeenAt, nowMs)}`}</span>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
