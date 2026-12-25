import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import styles from './chat.module.css'
import type { UseChatResult } from './useChat'
import { parseAvatar } from '../../domain/avatar'

function MessageAvatar({ avatar }: { avatar: string | null }): ReactElement {
  if (avatar === null) {
    return <span className={styles.avatar}>🙂</span>
  }
  const spec = parseAvatar(avatar)
  if (spec === null) {
    return <span className={styles.avatar}>❔</span>
  }
  if (spec.kind === 'emoji') {
    return <span className={styles.avatar} style={{ backgroundColor: spec.color }}>{spec.emoji}</span>
  }
  return <img className={styles.avatar} src={spec.dataUrl} alt="" width={16} height={16} />
}

export interface ChatViewProps {
  chat: UseChatResult
}

export default function ChatView({ chat }: ChatViewProps): ReactElement {
  const {
    messages,
    pendingMessageIds,
    devicePub,
    sending,
    sendError,
    sendMessage,
    markAllRead,
  } = chat

  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Mark all messages read while the chat view is open (SPEC §8.8 unread badge).
  useEffect(() => {
    if (devicePub !== null) {
      void markAllRead()
    }
  }, [devicePub, markAllRead])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setDraft(e.target.value)
  }, [])

  const handleSend = useCallback(async () => {
    const trimmed = draft.trim()
    if (trimmed === '') return
    const success = await sendMessage(trimmed)
    if (success) {
      setDraft('')
    }
  }, [draft, sendMessage])

  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>Chat</h1>
      </header>

      <section className={styles.messageList}>
        {messages.map((message) => {
          const own = message.authorDevicePub === devicePub
          const notSent = pendingMessageIds.has(message.messageId)

          return (
            <div
              key={message.messageId}
              className={own ? `${styles.message} ${styles.own}` : `${styles.message} ${styles.other}`}
            >
              <div className={styles.author}>
                <MessageAvatar avatar={message.authorAvatar} />
                <span>{message.authorName}</span>
              </div>
              <p className={styles.bubble}>{message.text}</p>
              {notSent && (
                <span className={styles.sentStatus}>· noch nicht gesendet</span>
              )}
              <span className={styles.time}>
                {new Date(message.createdAtMs).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          )
        })}
        {messages.length === 0 ? <p className={styles.empty}>Noch keine Nachrichten.</p> : null}
      </section>

      <div className={styles.inputArea}>
        <input
          ref={inputRef}
          className={styles.input}
          value={draft}
          onChange={handleInputChange}
          placeholder="Neue Nachricht…"
          aria-label="Nachricht eingeben"
        />
        <button
          className={styles.sendButton}
          onClick={handleSend}
          disabled={sending || draft.trim() === ''}
          aria-label="Nachricht senden"
        >
          {sending ? 'Senden…' : 'Senden'}
        </button>
      </div>

      {sendError ? <p className={styles.error}>{sendError}</p> : null}
    </div>
  )
}