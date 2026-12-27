import type { Event } from 'nostr-tools/pure'
import { compareHlc } from './hlc'
import { validateOp } from './ops'
import type { OpRejectionReason } from './ops'
import type { ControlState } from './control'
import { canApplyOp } from './opPermissions'
import type {
  AvailabilityStatus,
  DevicePublicKey,
  GeoPosition,
  HlcString,
  ImportSource,
  ItemSymbol,
  PriceObservation,
  Quantity,
  SignedOp,
} from './types'
import type { OpBody } from './types'

export interface ListState {
  listId: string
  name: string
  emoji: string | null
  color: string | null
  deleted: boolean
  lastHlc: HlcString
}

export interface ItemState {
  itemId: string
  listId: string
  name: string
  qty: Quantity
  atHome: Quantity | null
  note: string | null
  categoryId: string
  productRef: string | null
  source: ImportSource | null
  /** Optional item symbol (user feedback); “null” falls back to the category emoji. */
  symbol: ItemSymbol | null
  done: boolean
  doneHlc: HlcString | null
  doneStoreId: string | null
  doneGeo: GeoPosition | null
  deleted: boolean
  createdHlc: HlcString
  createdDevicePub: DevicePublicKey
  lastHlc: HlcString
}

export interface ChatMessageState {
  messageId: string
  authorDevicePub: DevicePublicKey
  text: string
  hlc: HlcString
  createdAtMs: number
}

export interface ProfileState {
  memberId: string
  name: string | null
  avatar: string | null
}

export interface AvailabilityState {
  nameKey: string
  chainId: string
  storeId: string | null
  status: AvailabilityStatus
  price: PriceObservation | null
  aisleHint: string | null
  observedHlc: HlcString
}

export interface GroupState {
  lists: Record<string, ListState>
  items: Record<string, ItemState>
  chatMessages: Record<string, ChatMessageState>
  profiles: Record<string, ProfileState>
  deviceNames: Record<string, string>
  categoryOverrides: Record<string, string>
  availability: Record<string, Record<string, AvailabilityState>>
}

export interface RejectedOp {
  eventId: string
  reason: OpRejectionReason
}

export interface FoldResult {
  state: GroupState
  rejected: RejectedOp[]
  /** Valid ops whose clock is more than 24 h ahead: stored, not applied (SPEC §4.1). */
  quarantined: SignedOp[]
}

export function emptyGroupState(): GroupState {
  return {
    lists: {},
    items: {},
    chatMessages: {},
    profiles: {},
    deviceNames: {},
    categoryOverrides: {},
    availability: {},
  }
}

/**
 * Fold signed operations into the group state (SPEC §4.2).
 *
 * Rules that make the fold commutative and idempotent:
 * 1. Duplicated events (same event id) are folded exactly once.
 * 2. Valid ops are sorted by HLC (event id as final tie breaker), so the
 *    arrival order is irrelevant.
 * 3. Application is "last writer wins per field" over that order; `done` and
 *    `deleted` are ordinary fields.
 *
 * When `controlState` is given, every op is also permission-checked against
 * the control chain (SPEC §5.3); forbidden ops are rejected.
 */
export function foldOps(
  events: Event[],
  expectedGroupId: string,
  nowMs: number,
  controlState: ControlState | null = null,
): FoldResult {
  const state = emptyGroupState()
  const rejected: RejectedOp[] = []
  const quarantined: SignedOp[] = []
  const seenEventIds = new Set<string>()
  const valid: { event: Event; body: OpBody }[] = []

  for (const event of events) {
    if (seenEventIds.has(event.id)) {
      continue
    }
    seenEventIds.add(event.id)
    const validation = validateOp(event, expectedGroupId, nowMs)
    if (!validation.ok) {
      if (validation.reason === 'too-far-in-future') {
        quarantined.push(event)
      } else {
        rejected.push({ eventId: event.id, reason: validation.reason })
      }
      continue
    }
    if (controlState !== null && !canApplyOp(controlState, event.pubkey, validation.body)) {
      rejected.push({ eventId: event.id, reason: 'forbidden' })
      continue
    }
    valid.push({ event: validation.op, body: validation.body })
  }

  valid.sort((left, right) => {
    const hlcOrder = compareHlc(left.body.hlc, right.body.hlc)
    if (hlcOrder !== 0) {
      return hlcOrder
    }
    if (left.event.id < right.event.id) {
      return -1
    }
    if (left.event.id > right.event.id) {
      return 1
    }
    return 0
  })

  for (const { event, body } of valid) {
    applyOp(state, event, body)
  }

  return { state, rejected, quarantined }
}

function applyListOp(state: GroupState, body: OpBody): void {
  if (body.type === 'list.create' || body.type === 'list.update') {
    const payload = body.payload
    const existing = state.lists[payload.listId]
    state.lists[payload.listId] = {
      listId: payload.listId,
      name: payload.name ?? existing?.name ?? '',
      emoji: payload.emoji ?? existing?.emoji ?? null,
      color: payload.color ?? existing?.color ?? null,
      deleted: existing?.deleted ?? false,
      lastHlc: body.hlc,
    }
    return
  }
  if (body.type === 'list.delete') {
    const existing = state.lists[body.payload.listId]
    if (!existing) {
      return
    }
    state.lists[body.payload.listId] = { ...existing, deleted: true, lastHlc: body.hlc }
  }
}

function applyItemOp(state: GroupState, body: OpBody, event: Event): void {
  if (body.type === 'item.create') {
    const payload = body.payload
    state.items[payload.itemId] = {
      itemId: payload.itemId,
      listId: payload.listId,
      name: payload.name,
      qty: payload.qty,
      atHome: null,
      note: payload.note ?? null,
      categoryId: payload.categoryId,
      productRef: payload.productRef ?? null,
      source: payload.source ?? null,
      symbol: payload.symbol ?? null,
      done: false,
      doneHlc: null,
      doneStoreId: null,
      doneGeo: null,
      deleted: false,
      createdHlc: body.hlc,
      createdDevicePub: event.pubkey,
      lastHlc: body.hlc,
    }
    return
  }
  if (body.type === 'item.update') {
    const existing = state.items[body.payload.itemId]
    if (!existing) {
      return
    }
    const fields = body.payload.fields
    const updated: ItemState = { ...existing, lastHlc: body.hlc }
    if (fields.name !== undefined) {
      updated.name = fields.name
    }
    if (fields.listId !== undefined) {
      updated.listId = fields.listId
    }
    if (fields.qty !== undefined) {
      updated.qty = fields.qty
    }
    if (fields.atHome !== undefined) {
      updated.atHome = fields.atHome
    }
    if (fields.note !== undefined) {
      updated.note = fields.note
    }
    if (fields.categoryId !== undefined) {
      updated.categoryId = fields.categoryId
    }
    if (fields.symbol !== undefined) {
      updated.symbol = fields.symbol
    }
    if (fields.productRef !== undefined) {
      updated.productRef = fields.productRef
    }
    state.items[existing.itemId] = updated
    return
  }
  if (body.type === 'item.check' || body.type === 'item.uncheck') {
    const existing = state.items[body.payload.itemId]
    if (!existing) {
      return
    }
    state.items[existing.itemId] = {
      ...existing,
      done: body.type === 'item.check',
      doneHlc: body.hlc,
      doneStoreId: body.type === 'item.check' ? (body.payload.storeId ?? null) : null,
      doneGeo: body.type === 'item.check' ? (body.payload.geo ?? null) : null,
      lastHlc: body.hlc,
    }
    return
  }
  if (body.type === 'item.delete' || body.type === 'item.restore') {
    const existing = state.items[body.payload.itemId]
    if (!existing) {
      return
    }
    state.items[existing.itemId] = {
      ...existing,
      deleted: body.type === 'item.delete',
      lastHlc: body.hlc,
    }
  }
}

function applyOp(state: GroupState, event: Event, body: OpBody): void {
  switch (body.type) {
    case 'list.create':
    case 'list.update':
    case 'list.delete':
      applyListOp(state, body)
      break
    case 'item.create':
    case 'item.update':
    case 'item.check':
    case 'item.uncheck':
    case 'item.delete':
    case 'item.restore':
      applyItemOp(state, body, event)
      break
    case 'chat.message':
      state.chatMessages[body.payload.messageId] = {
        messageId: body.payload.messageId,
        authorDevicePub: event.pubkey,
        text: body.payload.text,
        hlc: body.hlc,
        createdAtMs: event.created_at * 1000,
      }
      break
    case 'profile.set': {
      const payload = body.payload
      const existing = state.profiles[payload.memberId]
      state.profiles[payload.memberId] = {
        memberId: payload.memberId,
        name: payload.name ?? existing?.name ?? null,
        avatar: payload.avatar ?? existing?.avatar ?? null,
      }
      break
    }
    case 'device.rename':
      state.deviceNames[body.payload.devicePub] = body.payload.name
      break
    case 'category.override':
      state.categoryOverrides[body.payload.nameKey] = body.payload.categoryId
      break
    case 'availability.set': {
      const payload = body.payload
      const byNameKey = state.availability[payload.nameKey] ?? {}
      byNameKey[payload.chainId] = {
        nameKey: payload.nameKey,
        chainId: payload.chainId,
        storeId: payload.storeId ?? null,
        status: payload.status,
        price: payload.price ?? null,
        aisleHint: payload.aisleHint ?? null,
        observedHlc: body.hlc,
      }
      state.availability[payload.nameKey] = byNameKey
      break
    }
  }
}


