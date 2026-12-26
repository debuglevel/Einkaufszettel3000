/**
 * Activity logger (SPEC §13, user feedback): turns new ops and control entries
 * into human-readable info lines („Marie hat „Milch“ abgehakt“) for the
 * in-app log. The first snapshot after app start is absorbed silently so a
 * reload never replays the whole history; afterwards every new entry is
 * logged exactly once, regardless of which transport delivered it.
 */

import { describeControlEntry, describeOp } from '../domain/opDescriptions'
import type { OpBody } from '../domain/types'
import type { ControlBody } from '../domain/control'
import type { Logger } from '../lib/createLogger'

/** Resolves display names for the log lines. */
export interface ActivityDirectory {
  /** Person name of a member id (control chain); null when unknown. */
  memberName(memberId: string): string | null
  /** Person name behind a device key (member of the device); null when unknown. */
  memberNameForDevice(devicePub: string): string | null
}

export interface ObservedOp {
  id: string
  pubkey: string
  body: OpBody
}

export interface ObservedControlEntry {
  id: string
  pubkey: string
  body: ControlBody
}

export interface ActivityLogger {
  /** Seeds the name tables from the folded state; never logs. */
  seed(itemNames: Record<string, string>, deviceNames: Record<string, string>): void
  /** Logs human-readable lines for ops not seen yet. */
  observeOps(ops: ObservedOp[]): void
  /** Logs human-readable lines for control entries not seen yet. */
  observeControlEntries(entries: ObservedControlEntry[]): void
  /** §13: a join request arrived on the invite room. */
  logJoinRequest(deviceName: string): void
}

function shortKey(devicePub: string): string {
  return devicePub.slice(0, 4)
}

export function createActivityLogger(logger: Logger, directory: ActivityDirectory): ActivityLogger {
  const seenOpIds = new Set<string>()
  const seenControlIds = new Set<string>()
  const itemNames = new Map<string, string>()
  const deviceNames = new Map<string, string>()
  let seeded = false

  const context = {
    memberName: (memberId: string) => directory.memberName(memberId),
    itemName: (itemId: string) => itemNames.get(itemId) ?? null,
  }

  const actorLabel = (devicePub: string): string => {
    const member = directory.memberNameForDevice(devicePub)
    if (member !== null) return member
    const device = deviceNames.get(devicePub)
    if (device !== undefined) return `Gerät „${device}“`
    return shortKey(devicePub)
  }

  return {
    seed: (newItemNames, newDeviceNames) => {
      itemNames.clear()
      for (const [itemId, name] of Object.entries(newItemNames)) itemNames.set(itemId, name)
      deviceNames.clear()
      for (const [devicePub, name] of Object.entries(newDeviceNames)) deviceNames.set(devicePub, name)
      seeded = true
    },
    observeOps: (ops) => {
      // The first batch after startup is the existing history: absorb silently.
      const absorb = !seeded
      seeded = true
      for (const op of ops) {
        const isNew = !seenOpIds.has(op.id)
        seenOpIds.add(op.id)
        // Learn item names for later check/delete descriptions.
        if (op.body.type === 'item.create') {
          itemNames.set(op.body.payload.itemId, op.body.payload.name)
        } else if (op.body.type === 'item.update' && op.body.payload.fields.name !== undefined) {
          itemNames.set(op.body.payload.itemId, op.body.payload.fields.name)
        }
        if (absorb || !isNew) continue
        const description = describeOp(op.body, actorLabel(op.pubkey), context)
        if (description !== null) logger.info(description)
      }
    },
    observeControlEntries: (entries) => {
      const absorb = !seeded
      seeded = true
      for (const entry of entries) {
        const isNew = !seenControlIds.has(entry.id)
        seenControlIds.add(entry.id)
        if (entry.body.payload.type === 'device.add' && entry.body.payload.name !== undefined) {
          deviceNames.set(entry.body.payload.devicePub, entry.body.payload.name)
        }
        if (absorb || !isNew) continue
        const description = describeControlEntry(entry.body, actorLabel(entry.pubkey), context)
        if (description !== null) logger.info(description)
      }
    },
    logJoinRequest: (deviceName) => {
      logger.info(`Beitrittsanfrage von Gerät „${deviceName}“ erhalten`)
    },
  }
}
