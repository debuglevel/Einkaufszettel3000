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

/** Date label for the chat separator (user feedback: WhatsApp-style date bubbles). */
function dateLabel(createdAtMs: number, nowMs: number): string {
  const message = new Date(createdAtMs)
  message.setHours(0, 0, 0, 0)
  const today = new Date(nowMs)
  today.setHours(0, 0, 0, 0)
  const dayMs = 24 * 60 * 60 * 1000
  const diffDays = Math.round((today.getTime() - message.getTime()) / dayMs)
  if (diffDays === 0) return 'Heute'
  if (diffDays === 1) return 'Gestern'
  return message.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })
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

  let previousDateLabel: string | null = null

  return (
    <div className="flex flex-col gap-3">
      <header>
        <h1 className="text-lg font-bold">Chat</h1>
      </header>

      <section className="card flex min-h-64 flex-col gap-3 p-3">
        {messages.map((message) => {
          const own = message.authorDevicePub === devicePub
          const notSent = pendingMessageIds.has(message.messageId)
          // "Anna (Smartphone)": person name plus device name; without a profile name only the device name.
          const authorLabel = message.authorProfileName !== null
            ? `${message.authorProfileName} (${message.authorDeviceName ?? message.authorDevicePub.slice(0, 4)})`
            : (message.authorDeviceName ?? message.authorName)
          const dateLabelForMessage = dateLabel(message.createdAtMs, Date.now())
          const showDateSeparator = dateLabelForMessage !== previousDateLabel
          previousDateLabel = dateLabelForMessage

          return (
            <div key={message.messageId}>
              {showDateSeparator && (
                <div className="my-2 flex justify-center">
                  <span className="rounded-full bg-canvas px-3 py-1 text-xs text-ink-muted">{dateLabelForMessage}</span>
                </div>
              )}
              <div className={`flex gap-2 ${own ? 'flex-row-reverse' : ''}`}>
                <MessageAvatar avatar={message.authorAvatar} />
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${own ? 'rounded-tr-sm bg-primary-button text-white' : 'rounded-tl-sm border border-line bg-canvas'}`}>
                  <div className={`text-xs ${own ? 'text-white/80' : 'text-ink-muted'}`}>
                    <span className="font-semibold">{authorLabel}</span>
                  </div>
                  <p className="mt-1 break-words whitespace-pre-wrap">
                    {/* Time on the same line as the last text line (WhatsApp style). */}
                    <span className={`float-right ml-2 inline-flex items-center gap-1 text-[0.65rem] ${own ? 'text-white/80' : 'text-ink-muted'}`}>
                      {notSent && <span>noch nicht gesendet ·</span>}
                      <span>
                        {new Date(message.createdAtMs).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </span>
                    {message.text}
                  </p>
                </div>
              </div>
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
