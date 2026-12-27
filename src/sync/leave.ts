/**
 * Leaves the group with the current device and wipes this device (user feedback):
 * the control entry `device.remove` is appended (self-removal is allowed, SPEC
 * §5.3), published strictly (throws when no relay accepted it, so an offline
 * device never wipes itself), and only then all local data is destroyed.
 */
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import { getAppDatabase } from '../data/appDatabase'
import { appendControlPayload, loadControlChain } from './groupContext'
import { publishMailboxNow, stopSync } from './syncController'

/** The app prefix of this channel in localStorage (same format as lib/settings). */
function storagePrefixes(): string[] {
  const channel = import.meta.env.VITE_CHANNEL ?? 'live'
  return [`einkaufszettel3000.${channel}.`, 'einkaufszettel3000.theme']
}

/** Removes every app storage key of this channel (never other channels' data). */
function wipeLocalStorageForChannel(): void {
  try {
    const prefixes = storagePrefixes()
    const doomed: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key !== null && prefixes.some((prefix) => key.startsWith(prefix))) {
        doomed.push(key)
      }
    }
    for (const key of doomed) {
      localStorage.removeItem(key)
    }
  } catch {
    // localStorage may be unavailable
  }
}

/** Deletes this app's cache entries (the device is wiped entirely). */
async function wipeCaches(): Promise<void> {
  try {
    if ('caches' in window) {
      const names = await caches.keys()
      await Promise.all(names.map((name) => caches.delete(name)))
    }
  } catch {
    // CacheStorage may be unavailable
  }
}

/** Destroys all app data on this device: IndexedDB, local/session storage, caches. */
export async function wipeDeviceData(): Promise<void> {
  await getAppDatabase().delete()
  wipeLocalStorageForChannel()
  try {
    sessionStorage.clear()
  } catch {
    // sessionStorage may be unavailable
  }
  await wipeCaches()
}

/**
 * Appends `device.remove` for this device (skipped when it is already removed,
 * which makes retrying after a failed publish possible), publishes strictly and
 * wipes the device. Throws before wiping when the publish failed.
 */
export async function removeThisDeviceAndWipe(): Promise<void> {
  const database = getAppDatabase()
  const device = await loadOrCreateDeviceIdentity(database)
  const chain = await loadControlChain(database)
  if (chain.state.devices[device.devicePub] !== undefined) {
    await appendControlPayload(
      database,
      device,
      chain,
      { type: 'device.remove', targetDevicePub: device.devicePub },
      () => Date.now(),
    )
  }
  await publishMailboxNow()
  // Stop the transports and watchers first: a still-open mailbox subscription
  // would otherwise let peers republish their chain into the wiped database.
  await stopSync()
  await wipeDeviceData()
  try {
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
  } catch {
    // history may be unavailable
  }
  window.location.reload()
}
