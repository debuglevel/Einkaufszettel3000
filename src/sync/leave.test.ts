import 'fake-indexeddb/auto'

import { describe, expect, it } from 'vitest'
import { wipeDeviceData } from './leave'
import { getAppDatabase } from '../data/appDatabase'
import { createAppDatabase } from '../data/db'

describe('wipeDeviceData', () => {
  it('removes the channel storage keys, the theme, the session storage and the database rows', async () => {
    localStorage.setItem('einkaufszettel3000.live.tab', 'chat')
    localStorage.setItem('einkaufszettel3000.theme', 'dark')
    localStorage.setItem('einkaufszettel3000.preview.tab', 'liste')
    sessionStorage.setItem('probe', 'value')

    const database = getAppDatabase()
    await database.meta.put({ key: 'probe-row', value: 42 })

    await wipeDeviceData()

    expect(localStorage.getItem('einkaufszettel3000.live.tab')).toBeNull()
    expect(localStorage.getItem('einkaufszettel3000.theme')).toBeNull()
    // Other channels are never touched (preview safety).
    expect(localStorage.getItem('einkaufszettel3000.preview.tab')).toBe('liste')
    expect(sessionStorage.getItem('probe')).toBeNull()
    // The database is deleted; a fresh open recreates it empty.
    const fresh = createAppDatabase()
    expect(await fresh.meta.count()).toBe(0)
    await fresh.delete()

    localStorage.removeItem('einkaufszettel3000.preview.tab')
  })
})
