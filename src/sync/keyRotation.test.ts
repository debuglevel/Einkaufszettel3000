import "fake-indexeddb/auto"
import { describe, it, expect } from 'vitest'

import { createAppDatabase } from '../data/db'
import {
  applyControlEntry,
  applyDerivationsToContext,
  triggersRotation,
  rotateEpochKey,
} from './keyRotation'
import type { GroupContext } from '../sync/types'

describe('keyRotation', () => {
  /** Helper: create a minimal ControlState with 2 members. */
  function newState(): any {
    return {
      groupName: 'Gruppe',
      members: {
        member1: { memberId: 'member1', name: 'Alice', roles: { admin: false, owner: true } },
        member2: { memberId: 'member2', name: 'Bob', roles: { admin: false, owner: false } },
      },
      devices: {
        deviceA: { devicePub: 'deviceA', memberId: 'member1' },
        deviceB: { devicePub: 'deviceB', memberId: 'member2' },
      },
      ownerMemberId: 'member1',
      epoch: 0,
    }
  }

  /** Helper: create a GroupContext with synthetic hex fields. */
  function newContext(): GroupContext {
    return {
      groupId: 'group-1',
      derivationSecret: 'pairing-secret',
      roomId: 'room-1',
      roomPassword: 'pass-1',
      payloadKey: 'payloadKey-from-pairing',
      mailboxTopic: 'mailbox-topic',
      appId: 'channel-preview',
      relayUrls: [],
    }
  }

  describe('rotateEpochKey', () => {
    it('stores a new epoch key in meta and returns derivations (SPEC §12)', async () => {
      const database = createAppDatabase()
      const first = await rotateEpochKey(database)
      const second = await rotateEpochKey(database)
      expect(first.newEpochKeyHex).not.toBe(second.newEpochKeyHex)
      // meta should contain the second key
      const meta = await database.meta.get('epoch-key')
      expect(meta?.value).toEqual({ epochKey: second.newEpochKeyHex })
      await database.delete()
    })

    it('derivations differ after rotation', async () => {
      const database = createAppDatabase()
      const { derivations } = await rotateEpochKey(database)
      expect(derivations.payloadKey).toMatch(/^[0-9a-f]{64}$/)
      expect(derivations.roomPassword).toMatch(/^[0-9a-f]{64}$/)
      expect(derivations.roomId).toMatch(/^[0-9a-f]{64}$/)
      expect(derivations.mailboxTopic).toMatch(/^[0-9a-f]{64}$/)
      await database.delete()
    })
  })

  describe('triggersRotation', () => {
    function body(type: string, payload: unknown): any {
      return { groupId: 'group-1', prevId: null, epoch: 1, type, payload }
    }

    it('is true for member.remove and device.remove', () => {
      expect(triggersRotation(body('member.remove', { targetMemberId: 'member2' }))).toBe(true)
      expect(triggersRotation(body('device.remove', { targetDevicePub: 'deviceB' }))).toBe(true)
    })
    it('is false for other control types', () => {
      expect(triggersRotation(body('member.add', { memberId: 'member3' }))).toBe(false)
      expect(triggersRotation(body('group.rename', { name: 'x' }))).toBe(false)
      expect(triggersRotation(body('genesis', { ownerMemberId: 'member1', ownerDevicePub: 'deviceA' }))).toBe(false)
    })
  })

  describe('applyDerivationsToContext', () => {
    it('updates all four group key fields while preserving other fields', async () => {
      const context = newContext()
      const result = await rotateEpochKey(createAppDatabase())
      const next = applyDerivationsToContext(context, result.derivations)
      expect(next.payloadKey).not.toBe(context.payloadKey)
      expect(next.roomPassword).not.toBe(context.roomPassword)
      expect(next.roomId).not.toBe(context.roomId)
      expect(next.mailboxTopic).not.toBe(context.mailboxTopic)
      expect(next.groupId).toBe(context.groupId)
      expect(next.derivationSecret).toBe(context.derivationSecret)
      expect(next.appId).toBe(context.appId)
      expect(next.relayUrls).toEqual(context.relayUrls)
    })
  })

  describe('applyControlEntry', () => {
    it('removes a member and rotates the epoch when authorized', async () => {
      const database = createAppDatabase()
      const state = newState()
      const context = newContext()
      const entry: any = {
        groupId: 'group-1',
        prevId: null,
        epoch: 1,
        type: 'member.remove',
        payload: { type: 'member.remove', targetMemberId: 'member2' },
      }
      const { state: nextState, context: nextContext } = await applyControlEntry(
        database,
        state,
        'deviceA',
        entry,
        context,
      )
      expect(nextState.members['member2']).toBeUndefined()
      expect(nextState.devices['deviceB']).toBeUndefined()
      expect(nextState.epoch).toBe(1)
      expect(nextContext.payloadKey).not.toBe(context.payloadKey)
      expect(nextContext.mailboxTopic).not.toBe(context.mailboxTopic)
      expect(nextContext.roomPassword).not.toBe(context.roomPassword)
      expect(nextContext.roomId).not.toBe(context.roomId)
      await database.delete()
    })

    it('rejects unauthorized signer (state unchanged)', async () => {
      const database = createAppDatabase()
      const state = newState()
      const context = newContext()
      const entry: any = {
        groupId: 'group-1',
        prevId: null,
        epoch: 1,
        type: 'member.remove',
        payload: { targetMemberId: 'member2' },
      }
      const { state: nextState, context: nextContext } = await applyControlEntry(
        database,
        state,
        'unknownDevice',
        entry,
        context,
      )
      expect(nextState).toBe(state)
      expect(nextContext).toBe(context)
      await database.delete()
    })

    it('does NOT rotate on non-removal entries', async () => {
      const database = createAppDatabase()
      const state = newState()
      const context = newContext()
      const entry: any = {
        groupId: 'group-1',
        prevId: null,
        epoch: 1,
        type: 'member.add',
        payload: { memberId: 'member3', name: 'Charlie' },
      }
      const { state: nextState, context: nextContext } = await applyControlEntry(
        database,
        state,
        'deviceA',
        entry,
        context,
      )
      expect(nextContext.payloadKey).toBe(context.payloadKey)
      expect(nextContext.mailboxTopic).toBe(context.mailboxTopic)
      expect(nextState.epoch).toBe(state.epoch)
      await database.delete()
    })
  })
})
