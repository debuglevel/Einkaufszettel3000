/**
 * Presence tracking for SPEC §8.9 (green/red dot per device, member avatar carries
 * a green dot if any of their devices is connected; offline after 40 s heartbeat).
 *
 * Heartbeat interval = 15 s, offline threshold = 40 s.
 */

export const HEARTBEAT_INTERVAL_MS = 15_000

export const OFFLINE_AFTER_MS = 40_000

/** Is the device still online? Returns true if lastSeenAt is set and within the offline window. */
export function isDeviceOnline(lastSeenAt: number | null, nowMs: number): boolean {
  return lastSeenAt !== null && nowMs - lastSeenAt <= OFFLINE_AFTER_MS
}

/** Is the member online (any of their devices)? Takes a map of devicePub -> lastSeenAt|null. */
export function isMemberOnline(devices: Record<string, number | null>, nowMs: number): boolean {
  return Object.values(devices).some((last) => isDeviceOnline(last, nowMs))
}

/** Human readable "zuletzt gesehen" label in German. */
export function lastSeenLabel(lastSeenAt: number | null, nowMs: number): string {
  if (lastSeenAt === null) return 'nie'
  const diff = nowMs - lastSeenAt
  if (isDeviceOnline(lastSeenAt, nowMs)) {
    const mins = Math.floor(diff / 60_000)
    if (mins > 0) {
      return mins === 1 ? 'vor 1 Minute' : `vor ${mins} Minuten`
    }
    const secs = Math.floor((diff % 60_000) / 1_000)
    return secs === 1 ? 'vor 1 Sekunde' : `vor ${secs} Sekunden`
  }
  return 'seit heute'
}
