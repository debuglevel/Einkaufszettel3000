import 'fake-indexeddb/auto'

import { describe, expect, it } from 'vitest'
import { createAppDatabase } from '../data/db'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import { createSignedOp } from '../domain/ops'
import { createSignedControlEntry } from '../domain/controlEvents'
import { createControlRepository } from '../data/controlRepository'
import type { ControlBody } from '../domain/control'
import { formatHlc } from '../domain/hlc'
import { createOpsRepository } from '../data/opsRepository'
import {
  deleteOpsForOtherGroups,
  setJoinPending,
  ensureGroupContext,
  getOpsByGroup,
  hasLegacyOps,
  loadControlChain,
  opGroupId,
} from './groupContext'

const TEST_NOW = 1_700_000_000_000

describe('ensureGroupContext: stale foreign chain (post-wipe leftovers)', () => {
  it('discards a foreign chain without an epoch key and creates its own group', async () => {
    // Simulate the post-wipe state: a peer republished its control chain into
    // the emptied database; this device has neither membership nor epoch key.
    const database = createAppDatabase('group-context-stale-test')
    const device = await loadOrCreateDeviceIdentity(database)
    const foreignDatabase = createAppDatabase('group-context-stale-foreign')
    const foreignDevice = await loadOrCreateDeviceIdentity(foreignDatabase)
    const genesisBody: ControlBody = {
      groupId: '',
      prevId: null,
      epoch: 0,
      type: 'genesis',
      payload: { type: 'genesis', ownerMemberId: crypto.randomUUID(), ownerDevicePub: foreignDevice.devicePub, groupName: 'Fremd' },
    }
    await createControlRepository(database).putControlEntry(
      createSignedControlEntry(genesisBody, foreignDevice.secretKey, Math.floor(TEST_NOW / 1000)),
    )
    await foreignDatabase.delete()

    const context = await ensureGroupContext(database, device, () => TEST_NOW, 'Neu')
    expect(context).not.toBeNull()
    const chain = await loadControlChain(database)
    expect(chain.state.groupName).toBe('Neu')
    expect(chain.state.devices[device.devicePub]).toBeDefined()
    await database.delete()
  })

  it('does not touch a foreign chain while a join flow is pending', async () => {
    const database = createAppDatabase('group-context-stale-pending')
    const device = await loadOrCreateDeviceIdentity(database)
    const foreignDatabase = createAppDatabase('group-context-stale-pending-foreign')
    const foreignDevice = await loadOrCreateDeviceIdentity(foreignDatabase)
    const genesisBody: ControlBody = {
      groupId: '',
      prevId: null,
      epoch: 0,
      type: 'genesis',
      payload: { type: 'genesis', ownerMemberId: crypto.randomUUID(), ownerDevicePub: foreignDevice.devicePub, groupName: 'Fremd' },
    }
    await createControlRepository(database).putControlEntry(
      createSignedControlEntry(genesisBody, foreignDevice.secretKey, Math.floor(TEST_NOW / 1000)),
    )
    await foreignDatabase.delete()

    await setJoinPending(database, true)
    const context = await ensureGroupContext(database, device, () => TEST_NOW, 'Neu')
    expect(context).toBeNull()
    const chain = await loadControlChain(database)
    expect(chain.state.groupName).toBe('Fremd')
    await setJoinPending(database, false)
    await database.delete()
  })
})

describe('group context (TODO Task 2)', () => {
  it('bootstraps one group context: genesis id, epoch key, derivations', async () => {
    const database = createAppDatabase('group-context-test')
    const device = await loadOrCreateDeviceIdentity(database)
    const context = await ensureGroupContext(database, device, () => TEST_NOW)
    expect(context).not.toBeNull()
    expect(context?.groupId).toMatch(/^[0-9a-f]{64}$/)
    expect(context?.epochKeyHex).toMatch(/^[0-9a-f]{64}$/)
    expect(context?.derivations.roomId).toMatch(/^[0-9a-f]{64}$/)
    expect(context?.derivations.payloadKey).toMatch(/^[0-9a-f]{64}$/)
    // A second call returns the same context (no second genesis).
    const again = await ensureGroupContext(database, device, () => TEST_NOW)
    expect(again?.groupId).toBe(context?.groupId)
    const chain = await loadControlChain(database)
    expect(chain.groupId).toBe(context?.groupId)
    await database.delete()
  })

  it('creates the genesis with the requested group name (onboarding solo flow)', async () => {
    const database = createAppDatabase('group-context-name-test')
    const device = await loadOrCreateDeviceIdentity(database)
    const context = await ensureGroupContext(database, device, () => TEST_NOW, 'Meine Runde')
    expect(context).not.toBeNull()
    const chain = await loadControlChain(database)
    expect(chain.state.groupName).toBe('Meine Runde')
    await database.delete()
  })

  it('filters ops by group and detects legacy data', async () => {
    const database = createAppDatabase('group-context-legacy')
    const device = await loadOrCreateDeviceIdentity(database)
    const repository = createOpsRepository(database)
    const legacySecret = device.secretKey
    const legacyOp = createSignedOp(
      { groupId: 'default-group', seq: 1, hlc: formatHlc(1, 0, device.devicePub), type: 'item.create', payload: { itemId: 'x', name: 'Alt', qty: { amount: 1, unit: 'Stk' }, listId: 'default-list', categoryId: 'sonstiges' } },
      legacySecret,
      1,
    )
    await repository.putOp(legacyOp)
    // No group yet: every op is legacy.
    expect(await hasLegacyOps(database, null)).toBe(true)
    const context = await ensureGroupContext(database, device, () => TEST_NOW)
    expect(await hasLegacyOps(database, context?.groupId ?? null)).toBe(true)
    expect(await getOpsByGroup(database, context?.groupId ?? '')).toEqual([])
    expect(opGroupId(legacyOp)).toBe('default-group')

    await deleteOpsForOtherGroups(database, context?.groupId ?? null)
    expect(await hasLegacyOps(database, context?.groupId ?? null)).toBe(false)
    expect(await repository.getAllOps()).toEqual([])
    await database.delete()
  })
})
