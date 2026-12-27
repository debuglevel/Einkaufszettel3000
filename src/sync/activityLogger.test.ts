import { describe, expect, it, vi } from 'vitest'
import type { Logger } from '../lib/createLogger'
import { createActivityLogger } from './activityLogger'
import type { ActivityDirectory, ObservedControlEntry, ObservedOp } from './activityLogger'

function makeLogger(): Logger & { infoLines: string[] } {
  const infoLines: string[] = []
  return {
    infoLines,
    debug: () => {},
    info: (message: string) => { infoLines.push(message) },
    warn: vi.fn(),
    error: vi.fn(),
  }
}

function makeDirectory(): ActivityDirectory {
  return {
    memberName: (memberId) => (memberId === 'm1' ? 'Marie' : null),
    memberNameForDevice: (devicePub) => (devicePub === 'd1' ? 'Marie' : null),
  }
}

function op(id: string, pubkey: string, body: ObservedOp['body']): ObservedOp {
  return { id, pubkey, body }
}

function controlEntry(id: string, pubkey: string, body: ObservedControlEntry['body']): ObservedControlEntry {
  return { id, pubkey, body }
}

const itemCreate = (id: string, name: string): ObservedOp =>
  op(id, 'd1', { groupId: 'g', seq: 1, hlc: 'h', type: 'item.create', payload: { itemId: `item-${id}`, listId: 'l', name, qty: { amount: 1, unit: 'Stück' }, categoryId: 'sonstiges' } })

const itemCheck = (id: string, itemId: string): ObservedOp =>
  op(id, 'd1', { groupId: 'g', seq: 2, hlc: 'h', type: 'item.check', payload: { itemId } })

describe('activityLogger', () => {
  it('logs new ops with the actor name after seeding', () => {
    const logger = makeLogger()
    const activity = createActivityLogger(logger, makeDirectory())
    activity.seed({ 'item-1': 'Milch' }, {})
    activity.observeOps([itemCheck('op-1', 'item-1')])
    expect(logger.infoLines).toEqual(['Marie hat „Milch“ abgehakt'])
  })

  it('absorbs the first snapshot without logging (no replay after reload)', () => {
    const logger = makeLogger()
    const activity = createActivityLogger(logger, makeDirectory())
    activity.observeOps([itemCreate('op-old', 'Milch'), itemCheck('op-old2', 'item-op-old')])
    expect(logger.infoLines).toEqual([])
    activity.observeOps([itemCreate('op-new', 'Butter')])
    expect(logger.infoLines).toEqual(['Marie hat „Butter“ hinzugefügt'])
  })

  it('logs each op only once even when delivered twice', () => {
    const logger = makeLogger()
    const activity = createActivityLogger(logger, makeDirectory())
    activity.seed({}, {})
    const entry = itemCreate('op-1', 'Milch')
    activity.observeOps([entry])
    activity.observeOps([entry])
    expect(logger.infoLines).toHaveLength(1)
  })

  it('falls back to the device name and the short key for unknown actors', () => {
    const logger = makeLogger()
    const activity = createActivityLogger(logger, makeDirectory())
    activity.seed({}, { 'd2': 'Laptop' })
    activity.observeOps([op('op-1', 'd2', { groupId: 'g', seq: 1, hlc: 'h', type: 'chat.message', payload: { messageId: 'm', text: 'x' } })])
    activity.observeOps([op('op-2', 'd3', { groupId: 'g', seq: 2, hlc: 'h', type: 'chat.message', payload: { messageId: 'm2', text: 'x' } })])
    expect(logger.infoLines).toEqual(['Gerät „Laptop“ hat eine Nachricht gesendet', 'd3 hat eine Nachricht gesendet'])
  })

  it('notes device names from device.add and logs control entries once', () => {
    const logger = makeLogger()
    const activity = createActivityLogger(logger, makeDirectory())
    activity.seed({}, {})
    activity.observeControlEntries([
      controlEntry('c1', 'd1', { groupId: 'g', prevId: 'p', epoch: 1, type: 'device.add', payload: { type: 'device.add', memberId: 'm1', devicePub: 'd9', name: 'Laptop' } }),
    ])
    activity.observeControlEntries([
      controlEntry('c1', 'd1', { groupId: 'g', prevId: 'p', epoch: 1, type: 'device.add', payload: { type: 'device.add', memberId: 'm1', devicePub: 'd9', name: 'Laptop' } }),
    ])
    expect(logger.infoLines).toEqual(['Marie ist mit dem Gerät „Laptop“ der Gruppe beigetreten'])
  })

  it('logs join requests', () => {
    const logger = makeLogger()
    const activity = createActivityLogger(logger, makeDirectory())
    activity.logJoinRequest('Laptop')
    expect(logger.infoLines).toEqual(['Beitrittsanfrage von Gerät „Laptop“ erhalten'])
  })
})
