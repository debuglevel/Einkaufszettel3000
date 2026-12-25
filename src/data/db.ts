import Dexie from 'dexie'
import type { EntityTable } from 'dexie'
import type { SignedOp } from '../domain/types'
import type { SignedControlEvent } from '../domain/controlEvents'

export interface MetaEntry {
  key: string
  value: unknown
}

/**
 * Dexie schema. `ops` is the append-only signed operation log (the single
 * source of truth); `control` holds the hash-linked signed control chain
 * (SPEC §5.2); `meta` holds device-local settings such as the device key
 * pair (SPEC §3, §4).
 */
export type AppDatabase = Dexie & {
  ops: EntityTable<SignedOp, 'id'>
  control: EntityTable<SignedControlEvent, 'id'>
  meta: EntityTable<MetaEntry, 'key'>
}

/** A preview (VITE_CHANNEL) must never read or migrate live data (AGENTS.md). */
export function databaseNameForChannel(channel: string | undefined): string {
  return `einkaufszettel3000-${channel ?? 'live'}`
}

export function createAppDatabase(name: string = databaseNameForChannel(import.meta.env.VITE_CHANNEL)): AppDatabase {
  const database = new Dexie(name) as AppDatabase
  database.version(1).stores({
    ops: 'id',
    meta: 'key',
  })
  database.version(2).stores({
    ops: 'id',
    meta: 'key',
    control: 'id',
  })
  return database
}
