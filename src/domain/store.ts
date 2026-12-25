/**
 * Store chain definitions (SPEC §9).
 */
export type ChainId = 'REWE' | 'ALDI' | 'Lidl' | 'Kaufland' | 'dm' | string

export type StoreType = 'supermarket' | 'drugstore'

export interface ChainDef {
  id: ChainId
  name: string
  type: StoreType
  oft?: boolean
}

export const CHAINS: ChainDef[] = [
  { id: 'REWE', name: 'REWE', type: 'supermarket' },
  { id: 'ALDI', name: 'ALDI', type: 'supermarket' },
  { id: 'Lidl', name: 'Lidl', type: 'supermarket' },
  { id: 'Kaufland', name: 'Kaufland', type: 'supermarket' },
  { id: 'dm', name: 'dm', type: 'drugstore' },
]

export function isSupermarket(chainId: ChainId): boolean {
  return CHAINS.find((c) => c.id === chainId)?.type === 'supermarket'
}
