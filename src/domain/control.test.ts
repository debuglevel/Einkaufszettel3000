import { describe, expect, it } from 'vitest'
import { canApply } from './control'
import type { ControlBody, ControlState } from './control'

function buildState(): ControlState {
  return {
    groupName: 'Gruppe',
    members: {
      alice: { memberId: 'alice', name: null, roles: { admin: false, owner: false } },
    },
    devices: {
      devAlice: { devicePub: 'devAlice', memberId: 'alice' },
      devBob: { devicePub: 'devBob', memberId: 'alice' },
    },
    ownerMemberId: null,
    epoch: 1,
  }
}

function deviceRemove(targetDevicePub: string): ControlBody {
  return { groupId: 'g', prevId: 'prev', epoch: 1, type: 'device.remove', payload: { type: 'device.remove', targetDevicePub } } as unknown as ControlBody
}

describe('canApply: device.remove', () => {
  it('allows a device to remove itself', () => {
    expect(canApply(buildState(), 'devAlice', deviceRemove('devAlice'))).toBe(true)
  })

  it('allows removing another device of the own member', () => {
    expect(canApply(buildState(), 'devAlice', deviceRemove('devBob'))).toBe(true)
  })

  it('forbids removing a device of a foreign member', () => {
    const state = buildState()
    state.devices.devForeign = { devicePub: 'devForeign', memberId: 'someone-else' }
    state.members['someone-else'] = { memberId: 'someone-else', name: null, roles: { admin: false, owner: false } }
    expect(canApply(state, 'devAlice', deviceRemove('devForeign'))).toBe(false)
  })

  it('forbids removal of unknown devices', () => {
    expect(canApply(buildState(), 'devAlice', deviceRemove('devUnknown'))).toBe(false)
  })
})
