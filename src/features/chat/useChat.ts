import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocalList } from '../lists/useLocalList'
import { selectChatMessages } from '../../domain/selectors'
import type { ChatMessageViewModel } from '../../domain/selectors'
import { compareHlc } from '../../domain/hlc'

export interface UseChatResult {
  messages: ChatMessageViewModel[]
  pendingMessageIds: Set<string>
  lastReadHlc: string | null
  unreadCount: number
  devicePub: string | null
  sending: boolean
  sendError: string | null
  sendMessage(text: string): Promise<boolean>
  confirmMessageSent(messageId: string): Promise<void>
  markAllRead(): Promise<void>
}

/**
 * Hook for the "Chat" tab (SPEC §8.8).
 *
 * Reads group state via `useLocalList()`, computes chat messages with
 * `selectChatMessages` and derives an unread badge from messages newer than
 * the last read HLC. Own messages (authorDevicePub === devicePub) are aligned
 * to the right; messages still awaiting transport confirmation are marked
 * "noch nicht gesendet".
 *
 * Note: the hook instance must be owned by the app shell (not by the chat
 * view) so the unread badge updates while other tabs are active.
 */
export function useChat(): UseChatResult {
  const controller = useLocalList()
  const { state, sendChatMessage, getPendingChatMessageIds, confirmChatMessageSent, getChatLastReadHlc, setChatLastReadHlc, getDevicePub, getMemberIdsByDevicePub } = controller

  const [messages, setMessages] = useState<ChatMessageViewModel[]>([])
  const [pendingMessageIds, setPendingMessageIds] = useState<Set<string>>(new Set())
  const [lastReadHlc, setLastReadHlc] = useState<string | null>(null)
  const [devicePub, setDevicePub] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)

  // Load pending ids, last-read HLC and device pubkey once on mount.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [pending, lastRead, ownDevicePub] = await Promise.all([
        getPendingChatMessageIds(),
        getChatLastReadHlc(),
        getDevicePub(),
      ])
      if (cancelled) return
      setPendingMessageIds(new Set(pending))
      setLastReadHlc(lastRead)
      setDevicePub(ownDevicePub)
    })()
    return () => {
      cancelled = true
    }
  }, [getPendingChatMessageIds, getChatLastReadHlc, getDevicePub])

  // Recompute messages whenever the store state changes. The device-to-member mapping
  // comes from the control chain and lets the selector resolve profile names.
  useEffect(() => {
    if (state === null) return
    let cancelled = false
    void (async () => {
      const memberIdsByDevicePub = await getMemberIdsByDevicePub()
      if (cancelled) return
      setMessages(selectChatMessages(state, memberIdsByDevicePub))
    })()
    void getPendingChatMessageIds().then((ids) => setPendingMessageIds(new Set(ids)))
    return () => {
      cancelled = true
    }
  }, [state, getPendingChatMessageIds, getMemberIdsByDevicePub])

  const unreadCount = useMemo(() => {
    if (lastReadHlc === null) {
      return messages.length
    }
    return messages.filter((message) => compareHlc(message.hlc, lastReadHlc) > 0).length
  }, [messages, lastReadHlc])

  const sendMessage = useCallback(
    async (text: string): Promise<boolean> => {
      const trimmed = text.trim()
      if (trimmed.length === 0) {
        setSendError('Die Nachricht darf nicht leer sein.')
        return false
      }
      if (trimmed.length > 2000) {
        setSendError('Die Nachricht darf höchstens 2000 Zeichen haben.')
        return false
      }
      setSending(true)
      setSendError(null)
      try {
        await sendChatMessage(trimmed)
        const pending = await getPendingChatMessageIds()
        setPendingMessageIds(new Set(pending))
        return true
      } catch (cause) {
        setSendError(cause instanceof Error ? cause.message : 'Unbekannter Fehler')
        return false
      } finally {
        setSending(false)
      }
    },
    [sendChatMessage, getPendingChatMessageIds],
  )

  const confirmMessageSent = useCallback(async (messageId: string) => {
    await confirmChatMessageSent(messageId)
    const pending = await getPendingChatMessageIds()
    setPendingMessageIds(new Set(pending))
  }, [confirmChatMessageSent, getPendingChatMessageIds])

  const markAllRead = useCallback(async () => {
    if (messages.length === 0) return
    const newestHlc = messages[messages.length - 1].hlc
    await setChatLastReadHlc(newestHlc)
    setLastReadHlc(newestHlc)
  }, [messages, setChatLastReadHlc])

  return {
    messages,
    pendingMessageIds,
    lastReadHlc,
    unreadCount,
    devicePub,
    sending,
    sendError,
    sendMessage,
    confirmMessageSent,
    markAllRead,
  }
}