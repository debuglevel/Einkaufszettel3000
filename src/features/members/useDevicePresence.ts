import { useEffect, useState } from 'react'
import { HEARTBEAT_INTERVAL_MS, isDeviceOnline } from '../../domain/presence'

export interface DevicePresence {
  lastSeenAt: number | null
}

export function useDevicePresence(initial: Record<string, DevicePresence>): Record<string, DevicePresence> {
  const [presences, setPresences] = useState<Record<string, DevicePresence>>(initial)

  useEffect(() => {
    const pubs = Object.keys(initial)
    if (pubs.length === 0) return
    const timer = setInterval(() => {
      setPresences(() => {
        const next: Record<string, DevicePresence> = {}
        for (const pub of pubs) {
          next[pub] = { lastSeenAt: Date.now() }
        }
        return next
      })
    }, HEARTBEAT_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [])

  return presences
}

export function isOnline(presence: DevicePresence, nowMs: number): boolean {
  return isDeviceOnline(presence.lastSeenAt, nowMs)
}

export function lastSeenText(presence: DevicePresence, nowMs: number): string {
  return isDeviceOnline(presence.lastSeenAt, nowMs) ? 'online' : 'seit heute'
}
