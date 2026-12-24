import type { SignedOp } from './types'
import { compareHlc } from './hlc'

/** One entry in the “Verlauf” (history) of an item. */
export interface ItemHistoryEntry {
  /** The device that created the change. */
  devicePub: string
  /** Human‑readable time when the change happened (wall‑clock). */
  time: string
  /** The action that was performed. */
  action: 'create' | 'check' | 'uncheck' | 'update' | 'delete' | 'restore'
  /** The quantity after the action (may be null for check/uncheck). */
  qty: { amount: number; unit: string } | null
  /** Optional note attached to the op. */
  note: string | null
}

interface OpEntry {
  op: SignedOp
  hlc: string
  action: ItemHistoryEntry['action']
  qty: ItemHistoryEntry['qty']
  note: string | null
}

/**
 * Build a history of all ops that affected *itemId* in the given op set.
 * The result is sorted by HLC, so arrival order does not matter.
 */
export function itemHistory(
  ops: SignedOp[],
  itemId: string,
): ItemHistoryEntry[] {
  const entries: OpEntry[] = []

  for (const op of ops) {
    let body: unknown
    try {
      body = JSON.parse(op.content)
    } catch {
      continue
    }
    const parsed = body as {
      type?: string
      payload?: {
        itemId?: string
        qty?: { amount: number; unit: string }
        note?: string
        fields?: { qty?: { amount: number; unit: string }; note?: string }
      }
      body?: { hlc?: string }
    }
    if (parsed.body?.hlc === undefined) {
      continue
    }

    let action: OpEntry['action'] | null = null
    let qty: OpEntry['qty'] = null
    let note: string | null = null

    if (parsed.type === 'item.create' && parsed.payload?.itemId === itemId) {
      action = 'create'
      qty = parsed.payload?.qty ?? null
      note = parsed.payload?.note ?? null
    } else if (
      (parsed.type === 'item.check' || parsed.type === 'item.uncheck') &&
      parsed.payload?.itemId === itemId
    ) {
      action = parsed.type === 'item.check' ? 'check' : 'uncheck'
      note = null
    } else if (parsed.type === 'item.update' && parsed.payload?.itemId === itemId) {
      action = 'update'
      const fields = parsed.payload?.fields ?? {}
      qty = fields.qty ?? null
      note = fields.note ?? null
    } else if (
      (parsed.type === 'item.delete' || parsed.type === 'item.restore') &&
      parsed.payload?.itemId === itemId
    ) {
      action = parsed.type === 'item.delete' ? 'delete' : 'restore'
    }

    if (action !== null) {
      entries.push({ op, hlc: parsed.body.hlc as string, action, qty, note })
    }
  }

  entries.sort((left, right) => compareHlc(left.hlc, right.hlc))

  return entries.map((entry) => {
    const op = entry.op
    const time = new Date(op.created_at * 1000).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    })
    return {
      devicePub: op.pubkey,
      time,
      action: entry.action,
      qty: entry.qty,
      note: entry.note,
    }
  })
}