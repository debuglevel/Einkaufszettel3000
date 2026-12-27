import type { Event } from 'nostr-tools/pure'

/**
 * Nostr event kind used for the signed operation envelope (SPEC §4.1).
 * The event is only a signed container and is never published in clear text.
 */
export const OP_KIND = 9900

/**
 * Nostr event kind used for the signed control-chain envelope (SPEC §5.2).
 * Membership changes are a hash-linked chain of these events.
 */
export const CONTROL_KIND = 9901

/** X-only secp256k1 public key, 64 lowercase hex characters. */
export type DevicePublicKey = string

/** Hybrid logical clock string: "<wallMs:15 digits>-<counter:6 digits>-<devicePub>". */
export type HlcString = string

export const UNITS = ['Stk', 'g', 'kg', 'ml', 'l', 'Pck', 'Dose', 'Flasche', 'Bund'] as const
export type Unit = (typeof UNITS)[number]

/**
 * Units offered when editing a quantity (user feedback): the piece-like units
 * (Stück, Dose, Packung, Flasche, Bund) are simplified to one “empty” unit.
 * “Stk” stays the canonical stored value for compatibility with existing data.
 */
export const EDITABLE_UNITS: readonly Unit[] = ['Stk', 'g', 'kg', 'ml', 'l']

/**
 * Display label for a unit (user feedback): piece-like units are shown as
 * “empty” (only the number), „l“ is written out as „Liter“.
 */
export function unitDisplay(unit: string): string {
  if (unit === 'Stk' || unit === 'Pck' || unit === 'Dose' || unit === 'Flasche' || unit === 'Bund') {
    return ''
  }
  return unit === 'l' ? 'Liter' : unit
}

/** Label used in unit pickers: “Stück” is named there so the empty display stays understandable. */
export function unitSelectLabel(unit: string): string {
  return unit === 'Stk' ? 'Stück' : unitDisplay(unit)
}

/** Formats an amount with its unit, without a trailing space for “empty” units. */
export function formatQuantity(amount: number, unit: string): string {
  const display = unitDisplay(unit)
  return display === '' ? String(amount) : `${amount} ${display}`
}

/** An item symbol; “kind” keeps the payload open for other sources later (user feedback). */
export interface ItemSymbol {
  kind: 'emoji'
  emoji: string
}

export interface Quantity {
  amount: number
  unit: Unit
}

export interface ImportSource {
  kind: 'recipe'
  url?: string
  title: string
  importedAt: string
}

export interface GeoPosition {
  lat: number
  lon: number
  accuracy: number
}

export type OpType =
  | 'list.create'
  | 'list.update'
  | 'list.delete'
  | 'item.create'
  | 'item.update'
  | 'item.check'
  | 'item.uncheck'
  | 'item.delete'
  | 'item.restore'
  | 'chat.message'
  | 'profile.set'
  | 'device.rename'
  | 'category.override'
  | 'availability.set'

// ---- Payloads (SPEC §4.2) ----

export interface ListPayload {
  listId: string
  name?: string
  emoji?: string
  color?: string
}

export interface ItemCreatePayload {
  itemId: string
  listId: string
  name: string
  qty: Quantity
  note?: string
  categoryId: string
  productRef?: string
  source?: ImportSource
  symbol?: ItemSymbol
}

export interface ItemUpdateFields {
  name?: string
  listId?: string
  qty?: Quantity
  /** Change or clear (null) the „noch zuhause“ quantity. */
  atHome?: Quantity | null
  note?: string
  categoryId?: string
  productRef?: string
  /** Change or clear (null) the item symbol. */
  symbol?: ItemSymbol | null
}

export interface ItemUpdatePayload {
  itemId: string
  fields: ItemUpdateFields
}

export interface ItemCheckPayload {
  itemId: string
  storeId?: string
  geo?: GeoPosition
}

export interface ItemIdentifierPayload {
  itemId: string
}

export interface ChatMessagePayload {
  messageId: string
  text: string
}

export interface ProfileSetPayload {
  memberId: string
  name?: string
  avatar?: string
}

export interface DeviceRenamePayload {
  devicePub: DevicePublicKey
  name: string
}

export interface CategoryOverridePayload {
  nameKey: string
  categoryId: string
}

export type AvailabilityStatus = 'available' | 'unavailable'

export interface PriceObservation {
  value: number
  currency: 'EUR'
  observedAt: string
}

export interface AvailabilitySetPayload {
  nameKey: string
  chainId: string
  storeId?: string
  status: AvailabilityStatus
  price?: PriceObservation
  aisleHint?: string
}

// ---- Operation bodies (SPEC §4.1) ----

export interface OpBodyBase {
  groupId: string
  /** Per device and group, starts at 1, no gaps. */
  seq: number
  hlc: HlcString
}

export type OpBody = OpBodyBase &
  (
    | { type: 'list.create'; payload: ListPayload }
    | { type: 'list.update'; payload: ListPayload }
    | { type: 'list.delete'; payload: ListPayload }
    | { type: 'item.create'; payload: ItemCreatePayload }
    | { type: 'item.update'; payload: ItemUpdatePayload }
    | { type: 'item.check'; payload: ItemCheckPayload }
    | { type: 'item.uncheck'; payload: ItemCheckPayload }
    | { type: 'item.delete'; payload: ItemIdentifierPayload }
    | { type: 'item.restore'; payload: ItemIdentifierPayload }
    | { type: 'chat.message'; payload: ChatMessagePayload }
    | { type: 'profile.set'; payload: ProfileSetPayload }
    | { type: 'device.rename'; payload: DeviceRenamePayload }
    | { type: 'category.override'; payload: CategoryOverridePayload }
    | { type: 'availability.set'; payload: AvailabilitySetPayload }
  )

/**
 * A signed operation: a Nostr event of kind 9900 whose content is the JSON of
 * an `OpBody`. `event.pubkey` identifies the device, `event.id` the operation.
 */
export type SignedOp = Event
