import type { SignedControlEvent } from '../domain/controlEvents'
import type { AppDatabase } from './db'

/**
 * Persistence for the signed control chain (SPEC §5.2). Entries are stored as
 * Nostr events (kind 9901); the chain state is computed on read by folding.
 */
export interface ControlRepository {
  getAllControlEntries(): Promise<SignedControlEvent[]>
  putControlEntry(entry: SignedControlEvent): Promise<void>
  bulkPutControlEntries(entries: SignedControlEvent[]): Promise<void>
  clearControlEntries(): Promise<void>
}

export function createControlRepository(database: AppDatabase): ControlRepository {
  return {
    getAllControlEntries: async () => database.control.toArray(),
    putControlEntry: async (entry) => {
      await database.control.put(entry)
    },
    bulkPutControlEntries: async (entries) => {
      await database.control.bulkPut(entries)
    },
    clearControlEntries: async () => {
      await database.control.clear()
    },
  }
}
