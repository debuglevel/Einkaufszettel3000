/**
 * Human-readable activity descriptions for ops and control entries (SPEC §13,
 * user feedback): the in-app log shows who did what, in German, without ever
 * including chat message text (§13). Unknown types return null.
 */

import type { OpBody } from './types'
import type { ControlBody } from './control'

export interface DescribeContext {
  /** Person name of a member id (control chain); null when unknown. */
  memberName: (memberId: string) => string | null
  /** Item name of an item id (learned from item.create/item.update); null when unknown. */
  itemName: (itemId: string) => string | null
}

function quoted(value: string): string {
  return `„${value}“`
}

export function describeOp(body: OpBody, actor: string, context: DescribeContext): string | null {
  switch (body.type) {
    case 'item.create':
      return `${actor} hat ${quoted(body.payload.name)} hinzugefügt`
    case 'item.update': {
      const newName = body.payload.fields.name
      if (newName === undefined) return null
      const oldName = context.itemName(body.payload.itemId)
      return oldName !== null && oldName !== newName
        ? `${actor} hat ${quoted(oldName)} in ${quoted(newName)} umbenannt`
        : `${actor} hat einen Artikel in ${quoted(newName)} umbenannt`
    }
    case 'item.check':
    case 'item.uncheck': {
      const name = context.itemName(body.payload.itemId)
      if (name === null) return null
      return body.type === 'item.check'
        ? `${actor} hat ${quoted(name)} abgehakt`
        : `${actor} hat das Abhaken von ${quoted(name)} zurückgenommen`
    }
    case 'item.delete': {
      const name = context.itemName(body.payload.itemId)
      return name === null ? null : `${actor} hat ${quoted(name)} gelöscht`
    }
    case 'item.restore': {
      const name = context.itemName(body.payload.itemId)
      return name === null ? null : `${actor} hat ${quoted(name)} wiederhergestellt`
    }
    case 'chat.message':
      // §13: chat messages are logged without their text.
      return `${actor} hat eine Nachricht gesendet`
    case 'list.create':
      return body.payload.name === undefined ? null : `${actor} hat die Liste ${quoted(body.payload.name)} erstellt`
    case 'list.update':
      return body.payload.name === undefined ? null : `${actor} hat die Liste in ${quoted(body.payload.name)} umbenannt`
    case 'list.delete':
      return `${actor} hat eine Liste gelöscht`
    default:
      return null
  }
}

export function describeControlEntry(body: ControlBody, actor: string, context: DescribeContext): string | null {
  switch (body.payload.type) {
    case 'genesis':
      return `Die Gruppe ${quoted(body.payload.groupName ?? 'Einkaufsgruppe')} wurde von ${actor} erstellt`
    case 'group.rename':
      return `${actor} hat die Gruppe in ${quoted(body.payload.name)} umbenannt`
    case 'member.add': {
      const name = body.payload.name ?? context.memberName(body.payload.memberId)
      return name === null
        ? 'Ein neues Mitglied ist der Gruppe beigetreten'
        : `Neues Mitglied ${quoted(name)} ist der Gruppe beigetreten`
    }
    case 'member.remove':
      return `${actor} hat ein Mitglied aus der Gruppe entfernt`
    case 'device.add': {
      const member = context.memberName(body.payload.memberId)
      const who = member === null ? 'Jemand' : member
      return `${who} ist mit dem Gerät ${quoted(body.payload.name ?? 'unbekannt')} der Gruppe beigetreten`
    }
    case 'device.remove':
      return `${actor} hat ein Gerät aus der Gruppe entfernt`
    case 'invite.create':
      return body.payload.kind === 'person'
        ? `${actor} hat eine Einladung für eine Person erstellt`
        : `${actor} hat eine Einladung für ein weiteres Gerät erstellt`
    case 'invite.revoke':
      return `${actor} hat eine Einladung zurückgezogen`
    case 'owner.transfer':
      return `${actor} hat die Eigentümerrolle übertragen`
    case 'member.role':
      return `${actor} hat eine Rolle in der Gruppe geändert`
    default:
      return null
  }
}
