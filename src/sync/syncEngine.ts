/**
 * Live sync engine (SPEC §6.2, §15).
 *
 * Polls the Nostr mailbox (kind 30078) for new ops and forwards them to the
 * app. The transport itself (relay pool / Trystero) is injected via
 * `readEvents`, keeping this module network-free and testable.
 *
 * Wiring (Phase 15):
 *   - `publishOp(op)` validates a new chat.message op and forwards it to the
 *     app's publish path (mailbox transport's debounced publisher), which
 *     marks the message as pending until a relay ack arrives.
 *   - On relay confirmation (ack), the caller invokes
 *     `store.confirmChatMessageSent(messageId)` so the "noch nicht gesendet"
 *     badge disappears.
 */
import type { Event } from 'nostr-tools/pure'
import { readMailboxEvents } from './mailbox'
import { validateOp } from '../domain/ops'
import type { SignedOp } from '../domain/types'

export interface SyncEngineOptions {
  /** Mailbox topic derived from the group epoch key. */
  mailboxTopic: string
  /** AES-GCM payload key of the group epoch. */
  payloadKey: string
  /** Expected group id (ops for other groups are ignored). */
  groupId: string
  /** Obtains the latest mailbox events (relay subscription in the app; fake in tests). */
  readEvents: () => Promise<Event[]>
  /** Called once for every batch of newly seen, valid ops of this group. */
  onOps: (ops: SignedOp[]) => void
  /** Poll interval in ms (default 5000). */
  checkIntervalMs?: number
  now?: () => number
}

export interface SyncEngine {
  start(): void
  stop(): void
  checkNow(): Promise<void>
  /** Validates and forwards a single new op to the app's publish path. */
  publishOp: (op: SignedOp) => Promise<void>
}

export function createSyncEngine(options: SyncEngineOptions): SyncEngine {
  const now = options.now ?? Date.now
  const seenEventIds = new Set<string>()
  let timer: ReturnType<typeof setInterval> | null = null

  async function checkNow(): Promise<void> {
    const events = await options.readEvents()
    const ops = await readMailboxEvents(events, options.mailboxTopic, options.payloadKey)
    const fresh: SignedOp[] = []
    for (const op of ops) {
      if (seenEventIds.has(op.id)) continue
      seenEventIds.add(op.id)
      if (validateOp(op, options.groupId, now()).ok) {
        fresh.push(op)
      }
    }
    if (fresh.length > 0) {
      options.onOps(fresh)
    }
  }

  async function publishOp(op: SignedOp): Promise<void> {
    if (!validateOp(op, options.groupId, now()).ok) {
      return
    }
    // The op is new; forward it to the app so it can publish it via the
    // transport (debounced mailbox publisher / live Trystero room).
    options.onOps([op])
  }

  return {
    start: () => {
      if (timer !== null) return
      timer = setInterval(() => {
        void checkNow()
      }, options.checkIntervalMs ?? 5000)
      void checkNow()
    },
    stop: () => {
      if (timer !== null) {
        clearInterval(timer)
        timer = null
      }
    },
    checkNow,
    publishOp,
  }
}
