import { createAppDatabase } from './db'
import type { AppDatabase } from './db'

let appDatabase: AppDatabase | null = null

/**
 * The one shared Dexie connection of the app (one database per channel, see
 * AGENTS.md "Branch previews"). Feature hooks use this instead of opening
 * their own connection to the same database.
 */
export function getAppDatabase(): AppDatabase {
  appDatabase ??= createAppDatabase()
  return appDatabase
}
