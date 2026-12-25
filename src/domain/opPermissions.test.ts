import { describe, it, expect } from 'vitest'
import { canApplyOp } from './opPermissions'
import type { ControlState } from './control'
import type { OpBody } from './types'

const TEST_GROUP_ID = 'test-group'

function buildState(): ControlState {
  return {
    groupName: 'Gruppe',
    members: {
      alice: { memberId: 'alice', name: null, roles: { admin: false, owner: true } },
      bob: { memberId: 'bob', name: null, roles: { admin: false, owner: false } },
    },
    devices: {
      devAlice: { devicePub: 'devAlice', memberId: 'alice' },
      devBob: { devicePub: 'devBob', memberId: 'bob' },
    },
    ownerMemberId: 'alice',
    epoch: 0,
  }
}

function op(type: OpBody['type'], payload: Record<string, unknown>): OpBody {
  return { groupId: TEST_GROUP_ID, seq: 1, hlc: '0:0-0:x', type, payload } as unknown as OpBody
}

describe('canApplyOp', () => {
  it('allows profile.set for the signer own memberId', () => {
    expect(canApplyOp(buildState(), 'devAlice', op('profile.set', { memberId: 'alice', name: 'Anna' }))).toBe(true)
  })

  it('blocks profile.set for another member', () => {
    expect(canApplyOp(buildState(), 'devBob', op('profile.set', { memberId: 'alice' }))).toBe(false)
  })

  it('allows device.rename for the signer own device', () => {
    expect(canApplyOp(buildState(), 'devAlice', op('device.rename', { devicePub: 'devAlice', name: 'Handy' }))).toBe(true)
  })

  it('blocks device.rename for another member device', () => {
    expect(canApplyOp(buildState(), 'devBob', op('device.rename', { devicePub: 'devAlice', name: 'X' }))).toBe(false)
  })

  it('allows other op types for known devices', () => {
    const state = buildState()
    expect(canApplyOp(state, 'devBob', op('list.create', { listId: 'l1', name: 'Liste' }))).toBe(true)
    expect(canApplyOp(state, 'devBob', op('chat.message', { messageId: 'm1', text: 'Hallo' }))).toBe(true)
  })

  it('blocks ops from unknown device', () => {
    expect(canApplyOp(buildState(), 'unknown', op('list.create', { listId: 'l1', name: 'L' }))).toBe(false)
  })
})

