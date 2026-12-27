import { describe, expect, it } from 'vitest'
import { describeControlEntry, describeOp } from './opDescriptions'
import type { OpBody } from './types'
import type { ControlBody } from './control'

const context = {
  memberName: (memberId: string) => (memberId === 'm1' ? 'Marie' : null),
  itemName: (itemId: string) => (itemId === 'i1' ? 'Milch' : null),
}
const actor = 'Marie'

describe('describeOp', () => {
  it('describes creating, renaming, checking and deleting items', () => {
    const create: OpBody = { groupId: 'g', seq: 1, hlc: 'h', type: 'item.create', payload: { itemId: 'i2', listId: 'l', name: 'Butter', qty: { amount: 1, unit: 'Stück' }, categoryId: 'sonstiges' } }
    const update: OpBody = { groupId: 'g', seq: 2, hlc: 'h', type: 'item.update', payload: { itemId: 'i1', fields: { name: 'Laktosefrei' } } }
    const check: OpBody = { groupId: 'g', seq: 3, hlc: 'h', type: 'item.check', payload: { itemId: 'i1' } }
    const del: OpBody = { groupId: 'g', seq: 4, hlc: 'h', type: 'item.delete', payload: { itemId: 'i1' } }
    expect(describeOp(create, actor, context)).toBe('Marie hat „Butter“ hinzugefügt')
    expect(describeOp(update, actor, context)).toBe('Marie hat „Milch“ in „Laktosefrei“ umbenannt')
    expect(describeOp(check, actor, context)).toBe('Marie hat „Milch“ abgehakt')
    expect(describeOp(del, actor, context)).toBe('Marie hat „Milch“ gelöscht')
  })

  it('describes uncheck and restore with the learned item name', () => {
    const uncheck: OpBody = { groupId: 'g', seq: 1, hlc: 'h', type: 'item.uncheck', payload: { itemId: 'i1' } }
    const restore: OpBody = { groupId: 'g', seq: 2, hlc: 'h', type: 'item.restore', payload: { itemId: 'i1' } }
    expect(describeOp(uncheck, actor, context)).toBe('Marie hat das Abhaken von „Milch“ zurückgenommen')
    expect(describeOp(restore, actor, context)).toBe('Marie hat „Milch“ wiederhergestellt')
  })

  it('logs chat messages without their text (SPEC §13)', () => {
    const message: OpBody = { groupId: 'g', seq: 1, hlc: 'h', type: 'chat.message', payload: { messageId: 'm1', text: 'geheime Nachricht' } }
    const description = describeOp(message, actor, context)
    expect(description).toBe('Marie hat eine Nachricht gesendet')
    expect(description).not.toContain('geheime Nachricht')
  })

  it('describes list creation and ignores other op types', () => {
    const list: OpBody = { groupId: 'g', seq: 1, hlc: 'h', type: 'list.create', payload: { listId: 'l2', name: 'Party' } }
    const atHome: OpBody = { groupId: 'g', seq: 2, hlc: 'h', type: 'item.update', payload: { itemId: 'i1', fields: { atHome: { amount: 2, unit: 'Stück' } } } }
    expect(describeOp(list, actor, context)).toBe('Marie hat die Liste „Party“ erstellt')
    expect(describeOp(atHome, actor, context)).toBeNull()
  })
})

describe('describeControlEntry', () => {
  function body(payload: ControlBody['payload'], epoch = 1): ControlBody {
    return { groupId: 'g', prevId: 'p', epoch, type: payload.type, payload }
  }

  it('describes joins with member and device names', () => {
    const memberAdd = body({ type: 'member.add', memberId: 'm1', name: 'Marie' })
    const deviceAdd = body({ type: 'device.add', memberId: 'm1', devicePub: 'd1', name: 'Laptop' })
    expect(describeControlEntry(memberAdd, actor, context)).toBe('Neues Mitglied „Marie“ ist der Gruppe beigetreten')
    expect(describeControlEntry(deviceAdd, actor, context)).toBe('Marie ist mit dem Gerät „Laptop“ der Gruppe beigetreten')
  })

  it('describes renames, removals and invites', () => {
    const rename = body({ type: 'group.rename', name: 'Fachschaft' })
    const remove = body({ type: 'member.remove', targetMemberId: 'm2' })
    const invite = body({ type: 'invite.create', inviteId: 'i', kind: 'person', expiresAt: 99 })
    expect(describeControlEntry(rename, actor, context)).toBe('Marie hat die Gruppe in „Fachschaft“ umbenannt')
    expect(describeControlEntry(remove, actor, context)).toBe('Marie hat ein Mitglied aus der Gruppe entfernt')
    expect(describeControlEntry(invite, actor, context)).toBe('Marie hat eine Einladung für eine Person erstellt')
  })

  it('describes the genesis with the group name', () => {
    const genesis = body({ type: 'genesis', ownerMemberId: 'm1', ownerDevicePub: 'd1', groupName: 'Einkaufsgruppe' }, 0)
    expect(describeControlEntry(genesis, actor, context)).toBe('Die Gruppe „Einkaufsgruppe“ wurde von Marie erstellt')
  })
})
