/**
 * Join state machine (SPEC §7, joiner side, TODO Task 2): decodes the link
 * payload, opens the invite room derived from the invite secret, sends the
 * encrypted join request (re-sent as a heartbeat) and waits for the
 * NIP-44-encrypted welcome. Once it arrives it is verified (genesis id must
 * equal the `groupId` from the link) and imported; existing local data is
 * only replaced after the user confirms.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAppDatabase } from '../../data/appDatabase'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import { decodeJoinPayload, decryptWelcome } from '../../sync/join'
import type { JoinPayload } from '../../sync/join'
import {
  clearLocalOps,
  createJoinRequest,
  hasConflictingLocalData,
  importWelcome,
  verifyWelcome,
  welcomePayloadSchema,
} from '../../sync/joinFlow'
import { openInviteRoom } from '../../sync/inviteRoom'
import { getConfiguredRelayUrls } from '../../sync/syncController'
import type { InviteRoomHandle } from '../../sync/inviteRoom'
import { setJoinPending } from '../../sync/groupContext'

export type JoinPhase = 'form' | 'submitting' | 'pending' | 'joined' | 'error'

export interface JoinController {
  payload: JoinPayload | null
  expired: boolean
  phase: JoinPhase
  errorMessage: string | null
  confirmationCode: string | null
  groupName: string | null
  submit(input: { name: string; deviceName: string }): Promise<void>
}

const REQUEST_HEARTBEAT_MS = 3000

const appId = (): string => `einkaufszettel3000-${import.meta.env.VITE_CHANNEL ?? 'live'}`

export function useJoin(fragment: string): JoinController {
  const payload = useMemo(() => decodeJoinPayload(fragment), [fragment])
  const expired = payload !== null && payload.expiresAt <= Date.now()
  const [phase, setPhase] = useState<JoinPhase>('form')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [confirmationCode, setConfirmationCode] = useState<string | null>(null)
  const [groupName, setGroupName] = useState<string | null>(null)
  const roomRef = useRef<InviteRoomHandle | null>(null)
  const requestRef = useRef<Parameters<InviteRoomHandle['sendRequest']>[0] | null>(null)

  // While the join screen is open no local genesis may be created.
  useEffect(() => {
    if (payload === null) return
    void setJoinPending(getAppDatabase(), true)
    return () => {
      void setJoinPending(getAppDatabase(), false)
    }
  }, [payload])

  const handleWelcome = useCallback(async (envelope: { approverDevicePub: string; ciphertext: string }): Promise<void> => {
    if (payload === null) return
    const database = getAppDatabase()
    const device = await loadOrCreateDeviceIdentity(database)
    const welcome = decryptWelcome(device.secretKey, envelope.approverDevicePub, envelope.ciphertext, welcomePayloadSchema)
    verifyWelcome(welcome, payload.groupId)
    // Data from before the group may only be replaced after asking (TODO Task 2).
    if (await hasConflictingLocalData(database, welcome.groupId)) {
      const confirmed = window.confirm('Auf diesem Gerät gibt es schon Einkaufsdaten. Durch den Beitritt werden sie ersetzt. Fortfahren?')
      if (!confirmed) return
      await clearLocalOps(database)
    }
    const chain = await importWelcome(database, welcome)
    // The group exists now; the marker must not block the list store anymore.
    await setJoinPending(database, false)
    await roomRef.current?.close()
    roomRef.current = null
    setGroupName(chain.state.groupName)
    setPhase('joined')
  }, [payload])

  const submit = useCallback(async (input: { name: string; deviceName: string }) => {
    if (payload === null) {
      setPhase('error')
      setErrorMessage('Dieser Einladungslink ist ungültig.')
      return
    }
    setPhase('submitting')
    try {
      const device = await loadOrCreateDeviceIdentity(getAppDatabase())
      const { request, code } = await createJoinRequest(device, payload, input)
      const room = await openInviteRoom({ secretHex: payload.secret, appId: appId(), relayUrls: getConfiguredRelayUrls(), onWelcome: (envelope) => { void handleWelcome(envelope) } })
      roomRef.current = room
      requestRef.current = request
      setConfirmationCode(code)
      await room.sendRequest(request)
      setPhase('pending')
    } catch (cause) {
      setPhase('error')
      setErrorMessage(cause instanceof Error ? cause.message : 'Ein unbekannter Fehler ist aufgetreten.')
    }
  }, [payload, handleWelcome])

  // Heartbeat: the request is re-sent so an approver that opens the app later
  // still sees it (SPEC §7.3 "The approver may process this later").
  useEffect(() => {
    if (phase !== 'pending') return
    const timer = setInterval(() => {
      const request = requestRef.current
      if (request !== null) void roomRef.current?.sendRequest(request).catch(() => {})
    }, REQUEST_HEARTBEAT_MS)
    return () => {
      clearInterval(timer)
    }
  }, [phase])

  useEffect(() => {
    return () => {
      void roomRef.current?.close()
      roomRef.current = null
    }
  }, [])

  return { payload, expired, phase, errorMessage, confirmationCode, groupName, submit }
}
