import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import type { UseChatResult } from './useChat'
import { parseAvatar } from '../../domain/avatar'

const AVATAR_CLASS = 'inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-soft text-base'

function MessageAvatar({ avatar }: { avatar: string | null }): ReactElement {
  if (avatar === null) {
    return <span className={AVATAR_CLASS}>🙂</span>
  }
  const spec = parseAvatar(avatar)
  if (spec === null) {
    return <span className={AVATAR_CLASS}>❔</span>
  }
  if (spec.kind === 'emoji') {
    return <span className={AVATAR_CLASS} style={{ backgroundColor: spec.color }}>{spec.emoji}</span>
  }
  return <img className={`${AVATAR_CLASS} object-cover`} src={spec.dataUrl} alt="" width={32} height={32} />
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
    <div className="flex flex-col gap-3">
      <header>
        <h1 className="text-lg font-bold">Chat</h1>
      </header>

      <section className="card flex min-h-64 flex-col gap-3 p-3">
        {messages.map((message) => {
          const own = message.authorDevicePub === devicePub
          const notSent = pendingMessageIds.has(message.messageId)

          return (
            <div key={message.messageId} className={`flex flex-col ${own ? 'items-end' : 'items-start'}`}>
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <MessageAvatar avatar={message.authorAvatar} />
                <span className="font-semibold text-ink">{message.authorName}</span>
                <span>
                  {new Date(message.createdAtMs).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
              <p
                className={`mt-1 max-w-[85%] rounded-2xl px-3 py-2 ${
                  own ? 'rounded-br-sm bg-primary-button text-white' : 'border border-line bg-canvas'
                }`}
              >
                {message.text}
              </p>
              {notSent && <span className="text-xs text-ink-muted">· noch nicht gesendet</span>}
            </div>
          )
        })}
        {messages.length === 0 ? (
          <div className="m-auto py-8 text-center">
            <p aria-hidden="true" className="text-4xl">💬</p>
            <p className="mt-2 font-semibold">Noch keine Nachrichten.</p>
            <p className="text-sm text-ink-muted">Schicke die erste Nachricht an deine Gruppe.</p>
          </div>
        ) : null}
      </section>

      <div className="flex gap-2">
        <input
          ref={inputRef}
          className="field flex-1"
          value={draft}
          onChange={handleInputChange}
          placeholder="Neue Nachricht…"
          aria-label="Nachricht eingeben"
        />
        <button
          className="btn btn-primary shrink-0"
          onClick={handleSend}
          disabled={sending || draft.trim() === ''}
          aria-label="Nachricht senden"
        >
          {sending ? 'Senden…' : 'Senden'}
        </button>
      </div>

      {sendError ? <p className="font-semibold text-danger">{sendError}</p> : null}
    </div>
  )
}
