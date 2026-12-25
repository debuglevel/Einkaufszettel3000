import { describe, expect, it } from 'vitest'
import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import type { Event } from 'nostr-tools/pure'
import { createSignedControlEntry, foldControlEvents } from './controlEvents'
import type { ControlBody } from './control'

const CREATED_AT_SECONDS = 1_700_000_000

interface Signer {
  secretKey: Uint8Array
  devicePub: string
}

function createSigner(): Signer {
  const secretKey = generateSecretKey()
  return { secretKey, devicePub: getPublicKey(secretKey) }
}

function createGenesisBody(ownerMemberId: string, ownerDevicePub: string): ControlBody {
  return {
    groupId: '',
    prevId: null,
    epoch: 0,
    type: 'genesis',
    payload: { type: 'genesis', ownerMemberId, ownerDevicePub, groupName: 'Testgruppe' },
  }
}

function sign(body: ControlBody, signer: Signer): Event {
  return createSignedControlEntry(body, signer.secretKey, CREATED_AT_SECONDS)
}

describe('foldControlEvents', () => {
  it('folds genesis and appends entries in order', () => {
    const owner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const chain = foldControlEvents([genesis])
    expect(chain.groupId).toBe(genesis.id)
    expect(chain.headEventId).toBe(genesis.id)
    expect(chain.state.groupName).toBe('Testgruppe')
    expect(Object.keys(chain.state.members)).toEqual(['member-owner'])
    expect(chain.state.devices[owner.devicePub]?.memberId).toBe('member-owner')

    const renameBody: ControlBody = {
      groupId: genesis.id,
      prevId: genesis.id,
      epoch: chain.state.epoch,
      type: 'group.rename',
      payload: { type: 'group.rename', name: 'Neu' },
    }
    const renamed = foldControlEvents([genesis, sign(renameBody, owner)])
    expect(renamed.state.groupName).toBe('Neu')
    expect(renamed.headEventId).toBe(renamed.entries[1]?.id)
  })

  it('adds a member and their device through appended entries', () => {
    const owner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const inviteBody: ControlBody = {
      groupId: genesis.id,
      prevId: genesis.id,
      epoch: 0,
      type: 'invite.create',
      payload: { type: 'invite.create', inviteId: 'a'.repeat(64), kind: 'person', expiresAt: 1_800_000_000_000, maxUses: 20 },
    }
    const invite = sign(inviteBody, owner)
    const memberAddBody: ControlBody = {
      groupId: genesis.id,
      prevId: invite.id,
      epoch: 0,
      type: 'member.add',
      payload: { type: 'member.add', memberId: 'member-marie', name: 'Marie' },
    }
    const memberAdd = sign(memberAddBody, owner)
    const joinerDevicePub = getPublicKey(generateSecretKey())
    const deviceAddBody: ControlBody = {
      groupId: genesis.id,
      prevId: memberAdd.id,
      epoch: 0,
      type: 'device.add',
      payload: { type: 'device.add', memberId: 'member-marie', devicePub: joinerDevicePub, name: 'Handy' },
    }
    const deviceAdd = sign(deviceAddBody, owner)

    const chain = foldControlEvents([deviceAdd, genesis, memberAdd, invite])
    expect(chain.state.members['member-marie']?.name).toBe('Marie')
    expect(chain.state.devices[joinerDevicePub]?.memberId).toBe('member-marie')
    expect(chain.entries.map((entry) => entry.id)).toEqual([genesis.id, invite.id, memberAdd.id, deviceAdd.id])
  })

  it('ignores entries that are not linked to the chain', () => {
    const owner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const orphanBody: ControlBody = {
      groupId: genesis.id,
      prevId: 'f'.repeat(64),
      epoch: 0,
      type: 'group.rename',
      payload: { type: 'group.rename', name: 'Verwaist' },
    }
    const orphan = sign(orphanBody, owner)
    const chain = foldControlEvents([genesis, orphan])
    expect(chain.state.groupName).toBe('Testgruppe')
    expect(chain.orphaned.map((entry) => entry.id)).toEqual([orphan.id])
  })

  it('ignores entries with a wrong group id', () => {
    const owner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const foreignBody: ControlBody = {
      groupId: 'a'.repeat(64),
      prevId: genesis.id,
      epoch: 0,
      type: 'group.rename',
      payload: { type: 'group.rename', name: 'Fremd' },
    }
    const foreign = sign(foreignBody, owner)
    const chain = foldControlEvents([genesis, foreign])
    expect(chain.state.groupName).toBe('Testgruppe')
    expect(chain.orphaned.map((entry) => entry.id)).toEqual([foreign.id])
  })

  it('rejects a tampered signature', () => {
    const owner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const tampered: Event = { ...genesis, content: JSON.stringify(createGenesisBody('member-other', owner.devicePub)) }
    const chain = foldControlEvents([tampered])
    expect(chain.groupId).toBeNull()
    expect(chain.entries).toHaveLength(0)
  })

  it('dedupes duplicated events', () => {
    const owner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const chain = foldControlEvents([genesis, genesis, { ...genesis }])
    expect(chain.entries).toHaveLength(1)

describe('foldControlEvents permissions (SPEC §5.3/§7)', () => {
  function createMemberScenario(): { events: Event[]; joiner: Signer } {
    const owner = createSigner()
    const joiner = createSigner()
    const genesis = sign(createGenesisBody('member-owner', owner.devicePub), owner)
    const memberAddBody: ControlBody = {
      groupId: genesis.id,
      prevId: genesis.id,
      epoch: 0,
      type: 'member.add',
      payload: { type: 'member.add', memberId: 'member-marie', name: 'Marie' },
    }
    const memberAdd = sign(memberAddBody, owner)
    const deviceAddBody: ControlBody = {
      groupId: genesis.id,
      prevId: memberAdd.id,
      epoch: 0,
      type: 'device.add',
      payload: { type: 'device.add', memberId: 'member-marie', devicePub: joiner.devicePub, name: 'Handy' },
    }
    const deviceAdd = sign(deviceAddBody, owner)
    return { events: [genesis, memberAdd, deviceAdd], joiner }
  }

  it('stops at a forbidden entry: a member cannot invite persons', () => {
    const { events, joiner } = createMemberScenario()
    const headEventId = events[events.length - 1]?.id as string
    const genesisId = events[0]?.id as string
    const forbiddenBody: ControlBody = {
      groupId: genesisId,
      prevId: headEventId,
      epoch: 0,
      type: 'invite.create',
      payload: { type: 'invite.create', inviteId: 'b'.repeat(64), kind: 'person', expiresAt: 1_800_000_000_000 },
    }
    const forbidden = sign(forbiddenBody, joiner)

    const chain = foldControlEvents([...events, forbidden])
    expect(chain.state.members['member-marie']).toBeDefined()
    expect(chain.entries.map((entry) => entry.id)).not.toContain(forbidden.id)
    expect(chain.orphaned.map((entry) => entry.id)).toEqual([forbidden.id])
  })

  it('allows a member to invite a device for their own member', () => {
    const { events, joiner } = createMemberScenario()
    const headEventId = events[events.length - 1]?.id as string
    const genesisId = events[0]?.id as string
    const ownDeviceInviteBody: ControlBody = {
      groupId: genesisId,
      prevId: headEventId,
      epoch: 0,
      type: 'invite.create',
      payload: { type: 'invite.create', inviteId: 'c'.repeat(64), kind: 'device', memberId: 'member-marie', expiresAt: 1_800_000_000_000, maxUses: 1 },
    }
    const ownDeviceInvite = sign(ownDeviceInviteBody, joiner)

    const chain = foldControlEvents([...events, ownDeviceInvite])
    expect(chain.entries.map((entry) => entry.id)).toContain(ownDeviceInvite.id)
    expect(chain.orphaned).toHaveLength(0)
  })
})

    expect(chain.state.members['member-owner']).toBeDefined()
  })
})
