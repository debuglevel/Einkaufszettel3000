import type { ReactElement } from 'react'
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

const AVATAR_CLASS = 'inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-lg'

function MemberAvatar({ value }: { value: string | null }): ReactElement {
  const spec = value === null ? null : parseAvatar(value)
  if (spec === null) {
    return <span className={AVATAR_CLASS}>❔</span>
  }
  if (spec.kind === 'emoji') {
    return <span className={AVATAR_CLASS} style={{ background: spec.color }}>{spec.emoji}</span>
  }
  return <img className={`${AVATAR_CLASS} object-cover`} src={spec.dataUrl} alt="" width={40} height={40} />
}

export default function MembersView({ members, devices }: { members: MemberView[]; devices: DeviceView[] }): ReactElement {
  const devicePresence = useDevicePresence(Object.fromEntries(devices.map((device) => [device.devicePub, device.presence])))
  const nowMs = Date.now()
  return (
    <div className="flex flex-col gap-3">
      {members.map((member) => {
        const memberDevices = devices.filter((device) => device.memberId === member.memberId)
        const memberOnline = memberDevices.some((device) => {
          const presence = devicePresence[device.devicePub] ?? device.presence
          return isOnline(presence, nowMs)
        })
        return (
          <div key={member.memberId} className="card p-3">
            <div className="flex items-center gap-3">
              <MemberAvatar value={member.avatar} />
              <div className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{member.name ?? 'Unbekannter'}</span>
                <span className="text-xs text-ink-muted">{member.role}</span>
              </div>
              <span className={memberOnline ? 'text-xs font-semibold text-success' : 'text-xs font-semibold text-danger'}>
                {memberOnline ? 'online' : 'offline'}
              </span>
            </div>
            {memberDevices.map((device) => {
              const presence = devicePresence[device.devicePub] ?? device.presence
              const online = isOnline(presence, nowMs)
              return (
                <div key={device.devicePub} className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2 text-sm">
                  <span aria-hidden="true" className={`size-2.5 rounded-full ${online ? 'bg-success' : 'bg-danger'}`} />
                  <span className="truncate">{device.name ?? device.devicePub}</span>
                  <span className={online ? 'text-xs font-semibold text-success' : 'text-xs font-semibold text-danger'}>
                    {online ? 'online' : 'offline'}
                  </span>
                  <span className="ml-auto text-xs text-ink-muted">{`zuletzt gesehen: ${lastSeenLabel(presence.lastSeenAt, nowMs)}`}</span>
                </div>
              )
            })}
          </div>
        )
      })}
    </div>
  )
}
