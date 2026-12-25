/**
 * Availability state per item per chain (SPEC §9).
 * Three states:
 *   - verfügbar: item is known to be available at this chain
 *   - unbekannt: matches the chain's store type (default)
 *   - nicht verfügbar: explicitly reported or category not sold by this type
 */

export type AvailabilityState = 'verfügbar' | 'unbekannt' | 'nicht-verfügbar'

export interface ItemAvailability {
  chainId: string
  state: AvailabilityState
  lastCheckedAt: number | null
  price?: number
  lastSeenAt: number | null
}

export interface StoreViewState {
  selectedChain: string | null
  items: Record<string, ItemAvailability>
}
