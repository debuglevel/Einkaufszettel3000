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

export const UNITS = ['Stück', 'g', 'kg', 'ml', 'l', 'Packungen', 'Dose', 'Flasche', 'Bund'] as const
export type Unit = (typeof UNITS)[number]

/** Display label for a unit: „Stk“ is shown as „Stück“ (user feedback). */
export function unitDisplay(unit: string): string {
  return unit === 'Stück' ? 'Stück' : unit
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
}

export interface ItemUpdateFields {
  name?: string
  listId?: string
  qty?: Quantity
  atHome?: Quantity
  note?: string
  categoryId?: string
  productRef?: string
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
