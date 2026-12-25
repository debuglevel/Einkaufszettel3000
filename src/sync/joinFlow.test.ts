import 'fake-indexeddb/auto'

import { describe, expect, it } from 'vitest'
import { createAppDatabase } from '../data/db'
import type { AppDatabase } from '../data/db'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import { decodeJoinPayload } from './join'
import {
  approveJoinRequest,
  createInvite,
  ensureControlChain,
  importWelcome,
  loadControlChain,
  readPendingJoinRequests,
  takeWelcome,
} from './joinFlow'
import { submitJoinRequest } from './joinQueue'

const TEST_NOW = 1_700_000_000_000

interface Device {
  database: AppDatabase
  identity: DeviceIdentity
}

async function createDevice(name: string): Promise<Device> {
  const database = createAppDatabase(`join-flow-test-${name}`)
  const identity = await loadOrCreateDeviceIdentity(database)
  return { database, identity }
}

async function cleanup(devices: Device[]): Promise<void> {
  await Promise.all(devices.map((device) => device.database.delete()))
}

async function copyWelcome(inviter: Device, joiner: Device, requestId: string): Promise<void> {
  const entry = await inviter.database.meta.get(`join-welcome-${requestId}`)
  await joiner.database.meta.put({ key: `join-welcome-${requestId}`, value: entry?.value })
}

/** Simulates the transport: delivers the join-request queue to the approver. */
async function copyJoinRequestQueue(from: Device, to: Device): Promise<void> {
  const entry = await from.database.meta.get('join-requests')
  await to.database.meta.put({ key: 'join-requests', value: entry?.value })
}

describe('join flow (SPEC §7)', () => {
  it('creates a person invite and approves the join request end to end', async () => {
    const inviter = await createDevice('inviter')
    const joiner = await createDevice('joiner')
    try {
      const chain = await ensureControlChain(inviter.database, inviter.identity, 'Fachschaft', () => TEST_NOW)
      expect(chain.groupId).not.toBeNull()
      expect(chain.state.members[chain.state.ownerMemberId ?? '']?.roles.owner).toBe(true)

      const invite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const payload = decodeJoinPayload(invite.link.split('#/join/')[1] ?? '')
      expect(payload).not.toBeNull()
      expect(payload?.groupId).toBe(chain.groupId)
      expect(payload?.kind).toBe('person')

      const submission = await submitJoinRequest(joiner.database, joiner.identity.devicePub, payload as NonNullable<typeof payload>, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      expect(submission.code).toHaveLength(4)

      await copyJoinRequestQueue(joiner, inviter)
      expect(await readPendingJoinRequests(inviter.database)).toHaveLength(1)
      const requests = await readPendingJoinRequests(inviter.database)
      expect(requests[0]?.name).toBe('Marie')
      expect(requests[0]?.deviceName).toBe('Handy')
      expect(requests[0]?.code).toBe(submission.code)

      await approveJoinRequest(inviter.database, inviter.identity, submission.requestId, () => TEST_NOW)

      const inviterChain = await loadControlChain(inviter.database)
      const marieMember = Object.values(inviterChain.state.members).find((member) => member.name === 'Marie')
      expect(marieMember).toBeDefined()
      expect(inviterChain.state.devices[joiner.identity.devicePub]?.memberId).toBe(marieMember?.memberId)
      expect(await readPendingJoinRequests(inviter.database)).toEqual([])

      await copyWelcome(inviter, joiner, submission.requestId)
      const welcome = await takeWelcome(joiner.database, joiner.identity, submission.requestId, (payload as NonNullable<typeof payload>).groupId)
      expect(welcome).not.toBeNull()
      expect(welcome?.groupId).toBe(chain.groupId)

      const joinedChain = await importWelcome(joiner.database, welcome as NonNullable<typeof welcome>)
      expect(joinedChain.state.members[marieMember?.memberId ?? '']?.name).toBe('Marie')
      expect(joinedChain.groupId).toBe(chain.groupId)
    } finally {
      await cleanup([inviter, joiner])
    }
  })
})


describe('join flow validation (SPEC §7)', () => {
  it('rejects an expired link', async () => {
    const joiner = await createDevice('expired')
    try {
      const payload = {
        groupId: 'a'.repeat(64),
        epochKey: 'b'.repeat(64),
        kind: 'person' as const,
        expiresAt: TEST_NOW - 1000,
      }
      await expect(
        submitJoinRequest(joiner.database, joiner.identity.devicePub, payload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW),
      ).rejects.toThrow('Dieser Einladungslink ist abgelaufen.')
    } finally {
      await cleanup([joiner])
    }
  })

  it('rejects a welcome for a different group id', async () => {
    const inviter = await createDevice('inviter-mismatch')
    const joiner = await createDevice('joiner-mismatch')
    try {
      await ensureControlChain(inviter.database, inviter.identity, 'Gruppe', () => TEST_NOW)
      const invite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const payload = decodeJoinPayload(invite.link.split('#/join/')[1] ?? '') as NonNullable<ReturnType<typeof decodeJoinPayload>>
      const submission = await submitJoinRequest(joiner.database, joiner.identity.devicePub, payload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      await copyJoinRequestQueue(joiner, inviter)
      await approveJoinRequest(inviter.database, inviter.identity, submission.requestId, () => TEST_NOW)

      await copyWelcome(inviter, joiner, submission.requestId)
      await expect(
        takeWelcome(joiner.database, joiner.identity, submission.requestId, 'e'.repeat(64)),
      ).rejects.toThrow('Die Gruppe dieser Einladung stimmt nicht überein.')
    } finally {
      await cleanup([inviter, joiner])
    }
  })

  it('rejects empty names for person joins and empty device names', async () => {
    const joiner = await createDevice('validation')
    try {
      const payload = {
        groupId: 'a'.repeat(64),
        epochKey: 'b'.repeat(64),
        kind: 'person' as const,
        expiresAt: TEST_NOW + 60_000,
      }
      await expect(
        submitJoinRequest(joiner.database, joiner.identity.devicePub, payload, { name: '  ', deviceName: 'Handy' }, () => TEST_NOW),
      ).rejects.toThrow('Bitte gib deinen Namen ein.')
      await expect(
        submitJoinRequest(joiner.database, joiner.identity.devicePub, payload, { name: 'Marie', deviceName: ' ' }, () => TEST_NOW),
      ).rejects.toThrow('Bitte gib einen Gerätenamen ein.')
    } finally {
      await cleanup([joiner])
    }
  })

  it('a plain member cannot create person invites but can invite own devices', async () => {
    const inviter = await createDevice('inviter-member')
    const joiner = await createDevice('joiner-member')
    try {
      await ensureControlChain(inviter.database, inviter.identity, 'Gruppe', () => TEST_NOW)
      const personInvite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const personPayload = decodeJoinPayload(personInvite.link.split('#/join/')[1] ?? '') as NonNullable<ReturnType<typeof decodeJoinPayload>>
      const submission = await submitJoinRequest(joiner.database, joiner.identity.devicePub, personPayload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      await copyJoinRequestQueue(joiner, inviter)
      await approveJoinRequest(inviter.database, inviter.identity, submission.requestId, () => TEST_NOW)

      // The joiner's device is now a plain member of the inviter's chain:
      // person invites are forbidden for them, device invites for their own
      // member are allowed (SPEC §7).
      await expect(
        createInvite(inviter.database, joiner.identity, 'person', 'https://example.org/', () => TEST_NOW),
      ).rejects.toThrow('Du hast keine Berechtigung für diese Aktion.')
      await expect(
        createInvite(inviter.database, joiner.identity, 'device', 'https://example.org/', () => TEST_NOW),
      ).resolves.toHaveProperty('link')
    } finally {
      await cleanup([inviter, joiner])
    }
  })
})
