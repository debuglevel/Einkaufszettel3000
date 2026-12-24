import "fake-indexeddb/auto";

import { describe, it, expect } from 'vitest';
import { createAppDatabase } from '../data/db';
import { loadOrCreateDeviceIdentity } from './deviceIdentity';

describe('deviceIdentity', () => {
  it('creates a device identity and reuses it on reload', async () => {
    const database = createAppDatabase()
    const first = await loadOrCreateDeviceIdentity(database)
    await database.delete()
    const again = createAppDatabase()
    const second = await loadOrCreateDeviceIdentity(again)
    expect(second.devicePub).toBe(first.devicePub)
    expect(Array.from(second.secretKey)).toEqual(Array.from(first.secretKey))
    await again.delete()
  })

  it('rejects a corrupted stored identity', async () => {
    const database = createAppDatabase()
    await database.meta.put({ key: 'device-identity', value: { secretKey: 'short', devicePub: 'abcd' } })
    await expect(loadOrCreateDeviceIdentity(database)).rejects.toThrow()
    await database.delete()
  })
})

