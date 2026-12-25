/**
 * Join state machine (SPEC §7, joiner side): decodes the link payload, submits
 * the encrypted join request and polls for the welcome until the group's
 * approver confirms. Once the welcome arrives it is verified (genesis id must
 * equal the `groupId` from the link) and imported, making this device a member.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAppDatabase } from '../../data/appDatabase'
import { loadOrCreateDeviceIdentity } from '../../crypto/deviceIdentity'
import { decodeJoinPayload } from '../../sync/join'
import type { JoinPayload } from '../../sync/join'
import { importWelcome, takeWelcome } from '../../sync/joinFlow'
import { submitJoinRequest } from '../../sync/joinQueue'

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

const WELCOME_POLL_INTERVAL_MS = 3000

export function useJoin(fragment: string): JoinController {
  const payload = useMemo(() => decodeJoinPayload(fragment), [fragment])
  const expired = payload !== null && payload.expiresAt <= Date.now()
  const [phase, setPhase] = useState<JoinPhase>('form')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [confirmationCode, setConfirmationCode] = useState<string | null>(null)
  const [groupName, setGroupName] = useState<string | null>(null)
  const requestIdRef = useRef<string | null>(null)

  const submit = useCallback(async (input: { name: string; deviceName: string }) => {
    if (payload === null) {
      setPhase('error')
      setErrorMessage('Dieser Einladungslink ist ungültig.')
      return
    }
    setPhase('submitting')
    try {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      const result = await submitJoinRequest(database, device.devicePub, payload, input)
      requestIdRef.current = result.requestId
      setConfirmationCode(result.code)
      setPhase('pending')
    } catch (cause) {
      setPhase('error')
      setErrorMessage(cause instanceof Error ? cause.message : 'Ein unbekannter Fehler ist aufgetreten.')
    }
  }, [payload])

  useEffect(() => {
    if (phase !== 'pending' || payload === null || requestIdRef.current === null) return
    let cancelled = false
    const pollWelcome = async (): Promise<void> => {
      const database = getAppDatabase()
      const device = await loadOrCreateDeviceIdentity(database)
      const welcome = await takeWelcome(database, device, requestIdRef.current as string, payload.groupId)
      if (welcome === null) return
      const chain = await importWelcome(database, welcome)
      if (cancelled) return
      setGroupName(chain.state.groupName)
      setPhase('joined')
    }
    const timer = setInterval(() => {
      void pollWelcome().catch((cause: unknown) => {
        if (cancelled) return
        setPhase('error')
        setErrorMessage(cause instanceof Error ? cause.message : 'Ein unbekannter Fehler ist aufgetreten.')
      })
    }, WELCOME_POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [phase, payload])

  return { payload, expired, phase, errorMessage, confirmationCode, groupName, submit }
}
