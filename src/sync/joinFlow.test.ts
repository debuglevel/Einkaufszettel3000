import 'fake-indexeddb/auto'

import { describe, expect, it } from 'vitest'
import { createAppDatabase } from '../data/db'
import type { AppDatabase } from '../data/db'
import { loadOrCreateDeviceIdentity } from '../crypto/deviceIdentity'
import type { DeviceIdentity } from '../crypto/deviceIdentity'
import { decodeJoinPayload, encryptWelcome } from './join'
import {
  approveJoinRequest,
  createInvite,
  createJoinRequest,
  hasConflictingLocalData,
  importWelcome,
  readPendingJoinRequests,
  removeJoinRequest,
  storeInvite,
  storeJoinRequest,
  verifyWelcome,
} from './joinFlow'
import { ensureGroupContext, loadControlChain, setJoinPending } from './groupContext'
import { loadEpochKeyForGroup } from '../crypto/groupKeys'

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

/** Simulates the invite room: stores the request as the approver would receive it. */
async function deliverJoinRequest(joiner: Device, inviter: Device, request: Parameters<typeof storeJoinRequest>[2]): Promise<void> {
  await storeJoinRequest(inviter.database, request.inviteId, request, 'peer-joiner')
  void joiner
}

describe('group bootstrap (TODO Task 2)', () => {
  it('creates the genesis and epoch key on the first device', async () => {
    const device = await createDevice('first')
    try {
      const context = await ensureGroupContext(device.database, device.identity, () => TEST_NOW)
      expect(context).not.toBeNull()
      const chain = await loadControlChain(device.database)
      expect(chain.groupId).toBe(context?.groupId)
      expect(chain.state.members[chain.state.ownerMemberId ?? '']?.roles.owner).toBe(true)
      const epochKey = await loadEpochKeyForGroup(device.database, context?.groupId ?? '')
      expect(epochKey).not.toBeNull()
    } finally {
      await cleanup([device])
    }
  })

  it('does not create a genesis while a join flow is open', async () => {
    const device = await createDevice('joiner')
    try {
      await setJoinPending(device.database, true)
      const context = await ensureGroupContext(device.database, device.identity, () => TEST_NOW)
      expect(context).toBeNull()
      const chain = await loadControlChain(device.database)
      expect(chain.groupId).toBeNull()
      await setJoinPending(device.database, false)
      const after = await ensureGroupContext(device.database, device.identity, () => TEST_NOW)
      expect(after).not.toBeNull()
    } finally {
      await cleanup([device])
    }
  })
})

describe('join flow (SPEC §7, network messages)', () => {
  it('creates an invite without the epoch key and approves over stored requests', async () => {
    const inviter = await createDevice('inviter')
    const joiner = await createDevice('joiner')
    try {
      const context = await ensureGroupContext(inviter.database, inviter.identity, () => TEST_NOW)
      expect(context).not.toBeNull()

      const invite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const payload = decodeJoinPayload(invite.link.split('#/join/')[1] ?? '')
      expect(payload).not.toBeNull()
      expect(payload?.groupId).toBe(context?.groupId)
      expect(payload?.kind).toBe('person')
      // §7: the link never contains the epoch key.
      expect(JSON.stringify(payload)).not.toContain('epochKey')
      const storedEpochKey = await loadEpochKeyForGroup(inviter.database, context?.groupId ?? '')
      expect(payload?.secret).not.toBe(storedEpochKey?.bytes.length.toString(16))

      const submission = await createJoinRequest(joiner.identity, payload as NonNullable<typeof payload>, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      expect(submission.code).toHaveLength(4)

      await deliverJoinRequest(joiner, inviter, submission.request)
      const requests = await readPendingJoinRequests(inviter.database)
      expect(requests).toHaveLength(1)
      expect(requests[0]?.name).toBe('Marie')
      expect(requests[0]?.deviceName).toBe('Handy')
      expect(requests[0]?.peerId).toBe('peer-joiner')

      const welcome = await approveJoinRequest(inviter.database, inviter.identity, requests[0] as NonNullable<typeof requests>[0], () => TEST_NOW)
      expect(welcome.groupId).toBe(context?.groupId)

      const inviterChain = await loadControlChain(inviter.database)
      const marieMember = Object.values(inviterChain.state.members).find((member) => member.name === 'Marie')
      expect(marieMember).toBeDefined()
      expect(inviterChain.state.devices[joiner.identity.devicePub]?.memberId).toBe(marieMember?.memberId)
      expect(await readPendingJoinRequests(inviter.database)).toEqual([])

      // Simulate the NIP-44 welcome over the invite room.
      const ciphertext = encryptWelcome(inviter.identity.secretKey, joiner.identity.devicePub, welcome)
      const decrypted = (await import('./join')).decryptWelcome(
        joiner.identity.secretKey,
        inviter.identity.devicePub,
        ciphertext,
        (await import('./joinFlow')).welcomePayloadSchema,
      )
      verifyWelcome(decrypted, (payload as NonNullable<typeof payload>).groupId)
      const joinedChain = await importWelcome(joiner.database, decrypted)
      expect(joinedChain.state.members[marieMember?.memberId ?? '']?.name).toBe('Marie')
      expect(joinedChain.groupId).toBe(context?.groupId)
      expect(await loadEpochKeyForGroup(joiner.database, joinedChain.groupId as string)).not.toBeNull()
    } finally {
      await cleanup([inviter, joiner])
    }
  })

  it('re-approving a known device does not duplicate entries', async () => {
    const inviter = await createDevice('inviter-again')
    const joiner = await createDevice('joiner-again')
    try {
      await ensureGroupContext(inviter.database, inviter.identity, () => TEST_NOW)
      const invite = await createInvite(inviter.database, inviter.identity, 'device', 'https://example.org/', () => TEST_NOW)
      const payload = decodeJoinPayload(invite.link.split('#/join/')[1] ?? '') as NonNullable<ReturnType<typeof decodeJoinPayload>>
      const submission = await createJoinRequest(joiner.identity, payload, { name: '', deviceName: 'Laptop' }, () => TEST_NOW)
      await deliverJoinRequest(joiner, inviter, submission.request)
      const request = (await readPendingJoinRequests(inviter.database))[0]
      expect(request).toBeDefined()
      await approveJoinRequest(inviter.database, inviter.identity, request, () => TEST_NOW)
      const firstChain = await loadControlChain(inviter.database)
      const firstCount = Object.keys(firstChain.state.devices).length

      // The joiner re-requests (heartbeat); the approver re-sends the welcome.
      await storeJoinRequest(inviter.database, request.inviteId, request, 'peer-joiner')
      const again = await approveJoinRequest(inviter.database, inviter.identity, request, () => TEST_NOW)
      const secondChain = await loadControlChain(inviter.database)
      expect(Object.keys(secondChain.state.devices)).toHaveLength(firstCount)
      expect(again.epochKeyHex).not.toBe('')
    } finally {
      await cleanup([inviter, joiner])
    }
  })

  it('rejects a welcome for a different group id', async () => {
    const inviter = await createDevice('inviter-mismatch')
    const joiner = await createDevice('joiner-mismatch')
    try {
      await ensureGroupContext(inviter.database, inviter.identity, () => TEST_NOW)
      const invite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const payload = decodeJoinPayload(invite.link.split('#/join/')[1] ?? '') as NonNullable<ReturnType<typeof decodeJoinPayload>>
      const submission = await createJoinRequest(joiner.identity, payload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      await deliverJoinRequest(joiner, inviter, submission.request)
      const request = (await readPendingJoinRequests(inviter.database))[0]
      expect(request).toBeDefined()
      const welcome = await approveJoinRequest(inviter.database, inviter.identity, request, () => TEST_NOW)
      expect(() => verifyWelcome(welcome, 'e'.repeat(64))).toThrow('Die Gruppe dieser Einladung stimmt nicht überein.')
    } finally {
      await cleanup([inviter, joiner])
    }
  })

  it('rejects expired links, empty names and empty device names', async () => {
    const joiner = await createDevice('validation')
    try {
      const payload = {
        groupId: 'a'.repeat(64),
        secret: 'b'.repeat(64),
        kind: 'person' as const,
        expiresAt: TEST_NOW - 1000,
      }
      await expect(
        createJoinRequest(joiner.identity, payload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW),
      ).rejects.toThrow('Dieser Einladungslink ist abgelaufen.')
      const validPayload = { ...payload, expiresAt: TEST_NOW + 60_000 }
      await expect(
        createJoinRequest(joiner.identity, validPayload, { name: '  ', deviceName: 'Handy' }, () => TEST_NOW),
      ).rejects.toThrow('Bitte gib deinen Namen ein.')
      await expect(
        createJoinRequest(joiner.identity, validPayload, { name: 'Marie', deviceName: ' ' }, () => TEST_NOW),
      ).rejects.toThrow('Bitte gib einen Gerätenamen ein.')
    } finally {
      await cleanup([joiner])
    }
  })

  it('a plain member cannot create person invites but can invite own devices', async () => {
    const inviter = await createDevice('inviter-member')
    const joiner = await createDevice('joiner-member')
    try {
      await ensureGroupContext(inviter.database, inviter.identity, () => TEST_NOW)
      const personInvite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const personPayload = decodeJoinPayload(personInvite.link.split('#/join/')[1] ?? '') as NonNullable<ReturnType<typeof decodeJoinPayload>>
      const submission = await createJoinRequest(joiner.identity, personPayload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      await deliverJoinRequest(joiner, inviter, submission.request)
      const request = (await readPendingJoinRequests(inviter.database))[0]
      expect(request).toBeDefined()
      const welcome = await approveJoinRequest(inviter.database, inviter.identity, request, () => TEST_NOW)
      await importWelcome(joiner.database, welcome)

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

  it('detects conflicting local data before a welcome is imported', async () => {
    const inviter = await createDevice('inviter-conflict')
    const joiner = await createDevice('joiner-conflict')
    try {
      const ownContext = await ensureGroupContext(joiner.database, joiner.identity, () => TEST_NOW)
      await ensureGroupContext(inviter.database, inviter.identity, () => TEST_NOW)
      const invite = await createInvite(inviter.database, inviter.identity, 'person', 'https://example.org/', () => TEST_NOW)
      const payload = decodeJoinPayload(invite.link.split('#/join/')[1] ?? '') as NonNullable<ReturnType<typeof decodeJoinPayload>>
      expect(await hasConflictingLocalData(joiner.database, payload.groupId)).toBe(true)
      expect(await hasConflictingLocalData(joiner.database, ownContext?.groupId ?? '')).toBe(false)
      // Rejecting keeps the request; removing it clears the queue.
      const submission = await createJoinRequest(joiner.identity, payload, { name: 'Marie', deviceName: 'Handy' }, () => TEST_NOW)
      await storeInvite(joiner.database, { inviteId: submission.request.inviteId, secretHex: payload.secret, kind: 'device', expiresAt: payload.expiresAt })
      await storeJoinRequest(joiner.database, submission.request.inviteId, submission.request, 'peer')
      await removeJoinRequest(joiner.database, submission.request.inviteId, submission.request.requestId)
      expect(await readPendingJoinRequests(joiner.database)).toEqual([])
    } finally {
      await cleanup([inviter, joiner])
    }
  })
})
