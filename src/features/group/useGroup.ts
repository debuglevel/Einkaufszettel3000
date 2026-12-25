/**
 * Gruppe tab state (SPEC §7 inviter/approver side): loads the control chain,
 * creates invites (join links), reads/approves/rejects pending join requests.
 */

import { useCallback, useEffect, useState } from 'react'
import { getAppDatabase } from '../../data/appDatabase'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import {
  approveJoinRequest,
  createInvite,
  ensureControlChain,
  readPendingJoinRequests,
  rejectJoinRequest,
} from '../../sync/joinFlow'
import type { GroupInvite, PendingJoinRequest } from '../../sync/joinFlow'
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
  members: GroupMemberView[]
  devices: GroupDeviceView[]
  ownMemberId: string | null
  canInvitePersons: boolean
  invite: GroupInvite | null
  creatingInvite: boolean
  pendingJoinRequests: PendingJoinRequest[]
  statusMessage: string | null
  refresh(): Promise<void>
  createInviteLink(kind: 'device' | 'person'): Promise<void>
  approveRequest(requestId: string): Promise<void>
  rejectRequest(requestId: string): Promise<void>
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
  const [canInvitePersons, setCanInvitePersons] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      const nextChain = await ensureControlChain(database, device)
      setChain(nextChain)
      const member = nextChain.state.devices[device.devicePub] !== undefined
        ? nextChain.state.members[nextChain.state.devices[device.devicePub].memberId]
        : undefined
      setOwnMemberId(member?.memberId ?? null)
      setCanInvitePersons(member?.roles.owner === true || member?.roles.admin === true)
      setPendingJoinRequests(await readPendingJoinRequests(database))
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

  const createInviteLink = useCallback(async (kind: 'device' | 'person'): Promise<void> => {
    setCreatingInvite(true)
    setStatusMessage(null)
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      const appUrl = `${window.location.origin}${window.location.pathname}`
      setInvite(await createInvite(database, device, kind, appUrl))
      setStatusMessage('Einladung erstellt.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    } finally {
      setCreatingInvite(false)
    }
  }, [refresh])

  const approveRequest = useCallback(async (requestId: string): Promise<void> => {
    setStatusMessage(null)
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      await approveJoinRequest(database, device, requestId)
      setStatusMessage('Beitritt bestätigt.')
      await refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
    }
  }, [refresh])

  const rejectRequest = useCallback(async (requestId: string): Promise<void> => {
    setStatusMessage(null)
    try {
      const database = getAppDatabase()
      await rejectJoinRequest(database, requestId)
      setStatusMessage('Beitrittsgesuch abgelehnt.')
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
    members,
    devices,
    ownMemberId,
    canInvitePersons,
    invite,
    creatingInvite,
    pendingJoinRequests,
    statusMessage,
    refresh,
    createInviteLink,
    approveRequest,
    rejectRequest,
  }
}
