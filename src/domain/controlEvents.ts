/**
 * Signed control-chain events (SPEC §5.2): Nostr events of kind 9901 whose
 * bodies are hash-linked via `prevId`. The genesis entry uses `groupId: ''` in
 * its own body; the group id is the genesis event id (self-certifying). Every
 * later entry must name that group id and link to the current chain head.
 */

import { finalizeEvent, verifyEvent } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { CONTROL_KIND } from './types'
import { applyControl, canApply, parseControlBody } from './control'
import type { ControlBody, ControlState } from './control'

export type SignedControlEvent = Event

export interface ControlChainResult {
  /** Group id = genesis event id; null when the chain has no genesis yet. */
  groupId: string | null
  /** Event id of the newest applied entry; null when the chain is empty. */
  headEventId: string | null
  /** Control state after folding all applied entries. */
  state: ControlState
  /** Signed entries of the main chain in application order (genesis first). */
  entries: SignedControlEvent[]
  /** Bodies of `entries`, aligned by index. */
  bodies: ControlBody[]
  /** Signed, signature-valid events that could not be attached to the chain. */
  orphaned: SignedControlEvent[]
}

export function emptyControlState(): ControlState {
  return { groupName: null, members: {}, devices: {}, ownerMemberId: null, epoch: 0 }
}

/** Wrap a control body in a signed Nostr event (kind 9901). */
export function createSignedControlEntry(
  body: ControlBody,
  deviceSecretKey: Uint8Array,
  createdAtSeconds: number,
): SignedControlEvent {
  return finalizeEvent(
    {
      kind: CONTROL_KIND,
      tags: [],
      content: JSON.stringify(body),
      created_at: createdAtSeconds,
    },
    deviceSecretKey,
  )
}

/**
 * Validate a single control event: correct kind, valid signature and body.
 * When `expectedGroupId` is null only structural screening happens (used while
 * looking for the genesis root); otherwise the body must name that group and
 * may not be a second genesis.
 */
export function validateControlEvent(event: Event, expectedGroupId: string | null): ControlBody | null {
  if (event.kind !== CONTROL_KIND) return null
  const freshEvent: Event = {
    kind: event.kind,
    tags: event.tags,
    content: event.content,
    created_at: event.created_at,
    pubkey: event.pubkey,
    id: event.id,
    sig: event.sig,
  }
  if (!verifyEvent(freshEvent)) return null
  const body = parseControlBody(event.content)
  if (body === null) return null
  if (expectedGroupId === null) return body
  if (body.type === 'genesis') return null
  if (body.groupId !== expectedGroupId) return null
  return body
}

/**
 * Fold signed control events into the chain state. The walk starts at the
 * genesis (smallest event id wins when several exist) and follows `prevId`
 * links; each entry is permission-checked with `canApply` before it is
 * applied. Events that are not reachable from the genesis, have the wrong
 * group id, or fail a check remain unapplied and are reported as orphaned.
 */
export function foldControlEvents(events: Event[]): ControlChainResult {
  const byEventId = new Map<string, Event>()
  for (const event of events) {
    if (!byEventId.has(event.id)) {
      byEventId.set(event.id, event)
    }
  }

  const parsed: { event: Event; body: ControlBody }[] = []
  const genesisCandidates: { event: Event; body: ControlBody }[] = []
  for (const event of byEventId.values()) {
    const body = validateControlEvent(event, null)
    if (body === null) continue
    const record = { event, body }
    parsed.push(record)
    if (body.type === 'genesis' && body.prevId === null && body.groupId === '') {
      genesisCandidates.push(record)
    }
  }

  const orphaned: SignedControlEvent[] = []
  if (genesisCandidates.length === 0) {
    return { groupId: null, headEventId: null, state: emptyControlState(), entries: [], bodies: [], orphaned: parsed.map((record) => record.event) }
  }

  const genesis = genesisCandidates.reduce((best, candidate) => (candidate.event.id < best.event.id ? candidate : best))
  const groupId = genesis.event.id
  const state = emptyControlState()
  const entries: SignedControlEvent[] = []
  const bodies: ControlBody[] = []

  const applyRecord = (record: { event: Event; body: ControlBody }): boolean => {
    if (!canApply(state, record.event.pubkey, record.body)) return false
    const nextState = applyControl(state, record.body)
    state.groupName = nextState.groupName
    state.members = nextState.members
    state.devices = nextState.devices
    state.ownerMemberId = nextState.ownerMemberId
    state.epoch = nextState.epoch
    entries.push(record.event)
    bodies.push(record.body)
    return true
  }

  if (!applyRecord(genesis)) {
    return { groupId, headEventId: null, state: emptyControlState(), entries: [], bodies: [], orphaned: parsed.map((record) => record.event) }
  }
  let headEventId = genesis.event.id

  const byPrevId = new Map<string, { event: Event; body: ControlBody }[]>()
  for (const record of parsed) {
    if (record === genesis) continue
    if (record.body.type === 'genesis' || record.body.groupId !== groupId) continue
    const previousId = record.body.prevId ?? ''
    const list = byPrevId.get(previousId) ?? []
    list.push(record)
    byPrevId.set(previousId, list)
  }

  for (let guard = 0; guard <= parsed.length; guard += 1) {
    const candidates = byPrevId.get(headEventId) ?? []
    if (candidates.length === 0) break
    const next = candidates.reduce((best, candidate) => (candidate.event.id < best.event.id ? candidate : best))
    if (!applyRecord(next)) break
    headEventId = next.event.id
  }

  const appliedIds = new Set(entries.map((entry) => entry.id))
  for (const record of parsed) {
    if (!appliedIds.has(record.event.id)) {
      orphaned.push(record.event)
    }
  }

  return { groupId, headEventId, state, entries, bodies, orphaned }
}
