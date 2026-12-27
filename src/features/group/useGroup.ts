/**
 * Gruppe tab state (SPEC §7): loads the control chain, creates invites (join
 * links without the epoch key), reads/approves/rejects join requests that
 * arrive over the invite rooms (TODO Task 2).
 */

import { useCallback, useEffect, useState } from 'react'
import { getAppDatabase } from '../../data/appDatabase'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import { deleteOpsForOtherGroups, ensureGroupContext, hasLegacyOps, loadControlChain } from '../../sync/groupContext'
import {
  approveJoinRequest,
  createInvite,
  readPendingJoinRequests,
  removeJoinRequest,
} from '../../sync/joinFlow'
import type { GroupInvite, PendingJoinRequest } from '../../sync/joinFlow'
import { encryptWelcome } from '../../sync/join'
import { broadcastInvites, sendWelcomeOverInvite } from '../../sync/syncController'
import type { ControlChainResult } from '../../domain/controlEvents'

export interface GroupMemberView {
  memberId: string
  name: string | null
  role: 'owner' | 'admin' | 'member'
}

export interface GroupDeviceView {
  devicePub: string
  memberId: string
  name: string | null
}

export interface UseGroupResult {
  loading: boolean
  error: string | null
  groupName: string | null
  groupId: string | null
  members: GroupMemberView[]
  devices: GroupDeviceView[]
  ownMemberId: string | null
  ownDevicePub: string | null
  canInvitePersons: boolean
  invite: GroupInvite | null
  creatingInvite: boolean
  pendingJoinRequests: PendingJoinRequest[]
  statusMessage: string | null
  inviteStatusMessage: string | null
  joinStatusMessage: string | null
  hasLegacyData: boolean
  deleteLegacyData(): Promise<void>
  refresh(): Promise<void>
  createInviteLink(kind: 'device' | 'person'): Promise<void>
  approveRequest(request: PendingJoinRequest): Promise<void>
  rejectRequest(request: PendingJoinRequest): Promise<void>
}

const JOIN_REQUEST_POLL_INTERVAL_MS = 5000

export function useGroup(): UseGroupResult {
  const [chain, setChain] = useState<ControlChainResult | null>(null)
  const [pendingJoinRequests, setPendingJoinRequests] = useState<PendingJoinRequest[]>([])
  const [invite, setInvite] = useState<GroupInvite | null>(null)
  const [creatingInvite, setCreatingInvite] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [ownMemberId, setOwnMemberId] = useState<string | null>(null)
  const [ownDevicePub, setOwnDevicePub] = useState<string | null>(null)
  const [inviteStatusMessage, setInviteStatusMessage] = useState<string | null>(null)
  const [joinStatusMessage, setJoinStatusMessage] = useState<string | null>(null)
  const [canInvitePersons, setCanInvitePersons] = useState(false)
  const [hasLegacyData, setHasLegacyData] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      // The group is bootstrapped here and on first list use; a device in the
      // join flow never creates its own genesis (TODO Task 2).
      await ensureGroupContext(database, device)
      const nextChain = await loadControlChain(database)
      setChain(nextChain)
      const deviceEntry = nextChain.state.devices[device.devicePub]
      const member = deviceEntry !== undefined ? nextChain.state.members[deviceEntry.memberId] : undefined
      setOwnMemberId(member?.memberId ?? null)
      setOwnDevicePub(device.devicePub)
      setCanInvitePersons(member?.roles.owner === true || member?.roles.admin === true)
      setPendingJoinRequests(await readPendingJoinRequests(database))
      setHasLegacyData(await hasLegacyOps(database, nextChain.groupId))
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    }
  }, [])

  useEffect(() => {
    void refresh().finally(() => setLoading(false))
  }, [refresh])

  useEffect(() => {
    const timer = setInterval(() => {
      void refresh()
    }, JOIN_REQUEST_POLL_INTERVAL_MS)
    return () => {
      clearInterval(timer)
    }
  }, [refresh])

  // Data from before the group may be wiped only after asking (TODO Task 2).
  const deleteLegacyData = useCallback(async (): Promise<void> => {
    setStatusMessage(null)
    try {
      const database = getAppDatabase()
      const chain = await loadControlChain(database)
      await deleteOpsForOtherGroups(database, chain.groupId)
      setStatusMessage('Alte Daten gelöscht.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    }
  }, [refresh])

  const createInviteLink = useCallback(async (kind: 'device' | 'person'): Promise<void> => {
    setCreatingInvite(true)
    setInviteStatusMessage(null)
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      const appUrl = `${window.location.origin}${window.location.pathname}`
      setInvite(await createInvite(database, device, kind, appUrl))
      // Every member can approve later: share the invite secret over the main room.
      await broadcastInvites()
      setInviteStatusMessage('Einladung erstellt.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    } finally {
      setCreatingInvite(false)
    }
  }, [refresh])

  const approveRequest = useCallback(async (request: PendingJoinRequest): Promise<void> => {
    setJoinStatusMessage(null)
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      const welcome = await approveJoinRequest(database, device, request)
      await sendWelcomeOverInvite(request.inviteId, request.peerId, {
        approverDevicePub: device.devicePub,
        ciphertext: encryptWelcome(device.secretKey, request.joinerPublicKey, welcome),
      })
      setJoinStatusMessage('Beitritt bestätigt.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    }
  }, [refresh])

  const rejectRequest = useCallback(async (request: PendingJoinRequest): Promise<void> => {
    setJoinStatusMessage(null)
    try {
      const database = getAppDatabase()
      await removeJoinRequest(database, request.inviteId, request.requestId)
      setJoinStatusMessage('Beitrittsgesuch abgelehnt.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    }
  }, [refresh])

  const members: GroupMemberView[] = chain === null
    ? []
    : Object.values(chain.state.members).map((member) => ({
      memberId: member.memberId,
      name: member.name,
      role: member.roles.owner ? 'owner' : member.roles.admin ? 'admin' : 'member',
    }))

  const devices: GroupDeviceView[] = chain === null
    ? []
    : Object.values(chain.state.devices).map((device) => ({
      devicePub: device.devicePub,
      memberId: device.memberId,
      name: null,
    }))

  return {
    loading,
    error,
    groupName: chain?.state.groupName ?? null,
    groupId: chain?.groupId ?? null,
    members,
    devices,
    ownMemberId,
    ownDevicePub,
    canInvitePersons,
    invite,
    creatingInvite,
    pendingJoinRequests,
    statusMessage,
    inviteStatusMessage,
    joinStatusMessage,
    hasLegacyData,
    deleteLegacyData,
    refresh,
    createInviteLink,
    approveRequest,
    rejectRequest,
  }
}
