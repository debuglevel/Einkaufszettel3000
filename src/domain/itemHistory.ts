import type { SignedOp } from './types'
import { compareHlc } from './hlc'

/** One entry in the “Verlauf” (history) of an item. */
export interface ItemHistoryEntry {
  /** The device that created the change. */
  devicePub: string
  /** Human‑readable time when the change happened (wall‑clock, German locale). */
  time: string
  /** The action that was performed. */
  action: 'create' | 'check' | 'uncheck' | 'update' | 'delete' | 'restore'
  /** The quantity after the action (null when the action did not touch the quantity). */
  qty: { amount: number; unit: string } | null
  /** Optional note attached to the op. */
  note: string | null
  /** Raw names of the fields an item.update changed (e.g. 'qty', 'listId'). */
  changedFields: string[]
  /** The nostr event id, usable as a stable list key. */
  eventId: string
  /** Person name from the member profile (null when unknown; enriched by the controller). */
  memberName: string | null
  /** Device name from device.rename (null when the device is unnamed). */
  deviceName: string | null
}

interface OpEntry {
  hlc: string
  action: ItemHistoryEntry['action']
  qty: ItemHistoryEntry['qty']
  note: string | null
  changedFields: string[]
  eventId: string
  devicePub: string
  createdAt: number
}

interface ParsedOpContent {
  type?: string
  hlc?: string
  payload?: {
    itemId?: string
    qty?: { amount: number; unit: string }
    note?: string
    fields?: Record<string, unknown>
  }
}

/**
 * Build a history of all ops that affected *itemId* in the given op set.
 * The op content is the flat, signed op body ({ groupId, seq, hlc, type, payload }).
 * The result is sorted by HLC, so arrival order does not matter.
 */
export function itemHistory(ops: SignedOp[], itemId: string): ItemHistoryEntry[] {
  const entries: OpEntry[] = []

  for (const op of ops) {
    let parsed: ParsedOpContent
    try {
      parsed = JSON.parse(op.content) as ParsedOpContent
    } catch {
      continue
    }
    if (parsed.hlc === undefined || parsed.payload === undefined || parsed.payload.itemId !== itemId) {
      continue
    }

    let action: OpEntry['action'] | null = null
    let qty: OpEntry['qty'] = null
    let note: string | null = null
    let changedFields: string[] = []

    if (parsed.type === 'item.create') {
      action = 'create'
      qty = parsed.payload.qty ?? null
      note = parsed.payload.note ?? null
    } else if (parsed.type === 'item.check' || parsed.type === 'item.uncheck') {
      action = parsed.type === 'item.check' ? 'check' : 'uncheck'
    } else if (parsed.type === 'item.update') {
      action = 'update'
      const fields = parsed.payload.fields ?? {}
      changedFields = Object.keys(fields)
      qty = (fields.qty as ItemHistoryEntry['qty'] | undefined) ?? null
      note = (fields.note as string | undefined) ?? null
    } else if (parsed.type === 'item.delete') {
      action = 'delete'
    } else if (parsed.type === 'item.restore') {
      action = 'restore'
    }

    if (action !== null) {
      entries.push({
        hlc: parsed.hlc,
        action,
        qty,
        note,
        changedFields,
        eventId: op.id,
        devicePub: op.pubkey,
        createdAt: op.created_at,
      })
    }
  }

  entries.sort((left, right) => compareHlc(left.hlc, right.hlc))

  const formatter = new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  return entries.map((entry) => ({
    devicePub: entry.devicePub,
    time: formatter.format(entry.createdAt * 1000),
    action: entry.action,
    qty: entry.qty,
    note: entry.note,
    changedFields: entry.changedFields,
    eventId: entry.eventId,
    memberName: null,
    deviceName: null,
  }))
}
