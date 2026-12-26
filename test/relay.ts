/**
 * Small local Nostr relay for Playwright tests (SPEC §14).
 *
 * Implements REQ, EVENT, CLOSE and EOSE, stores events and filters by kind,
 * time range and `#<tag>` values (Trystero signals with `#x`). It listens on
 * 127.0.0.1 only and is never reachable from outside the test process.
 */
import { WebSocketServer } from 'ws'
import type { WebSocket } from 'ws'

export interface TestRelayEvent {
  id: string
  pubkey: string
  created_at: number
  kind: number
  tags: string[][]
  content: string
  sig: string
}

export interface TestRelayFilter {
  kinds?: number[]
  since?: number
  until?: number
  limit?: number
  [tagFilter: `#${string}`]: string[] | number[] | undefined
}

export interface TestRelay {
  /** WebSocket URL for the app's `relays` setting. */
  url: string
  events: TestRelayEvent[]
  close(): Promise<void>
}

function isTestRelayEvent(value: unknown): value is TestRelayEvent {
  if (typeof value !== 'object' || value === null) return false
  const event = value as Record<string, unknown>
  return typeof event.id === 'string'
    && typeof event.pubkey === 'string'
    && typeof event.created_at === 'number'
    && typeof event.kind === 'number'
    && Array.isArray(event.tags)
    && typeof event.content === 'string'
    && typeof event.sig === 'string'
}

function matchesFilter(event: TestRelayEvent, filter: TestRelayFilter): boolean {
  if (filter.kinds !== undefined && !filter.kinds.includes(event.kind)) return false
  // NIP-01 time bounds: stale events must not be replayed, otherwise clients
  // receive offers/answers from sessions that no longer exist.
  if (filter.since !== undefined && event.created_at < filter.since) return false
  if (filter.until !== undefined && event.created_at > filter.until) return false
  for (const [key, values] of Object.entries(filter)) {
    if (!key.startsWith('#') || !Array.isArray(values)) continue
    const tagName = key.slice(1)
    const wanted = values.map(String)
    const hasTag = event.tags.some((tag) => tag[0] === tagName && tag[1] !== undefined && wanted.includes(tag[1]))
    if (!hasTag) return false
  }
  return true
}

export async function startTestRelay(): Promise<TestRelay> {
  const events: TestRelayEvent[] = []
  const subscriptions = new Map<WebSocket, Map<string, TestRelayFilter[]>>()
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise<void>((resolve) => server.once('listening', () => resolve()))

  const send = (socket: WebSocket, message: unknown): void => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
  }

  const broadcast = (event: TestRelayEvent): void => {
    for (const [socket, open] of subscriptions) {
      for (const [subscriptionId, filters] of open) {
        if (filters.some((filter) => matchesFilter(event, filter))) {
          send(socket, ['EVENT', subscriptionId, event])
        }
      }
    }
  }

  server.on('connection', (socket: WebSocket) => {
    subscriptions.set(socket, new Map())
    socket.on('message', (raw) => {
      let message: unknown
      try {
        message = JSON.parse(raw.toString())
      } catch {
        send(socket, ['NOTICE', '', 'invalid: unparsable message'])
        return
      }
      if (!Array.isArray(message)) return
      const [messageType, ...rest] = message

      if (messageType === 'EVENT') {
        const event: unknown = rest[0]
        if (!isTestRelayEvent(event)) {
          send(socket, ['NOTICE', '', 'invalid: malformed event'])
          return
        }
        const duplicate = events.some((stored) => stored.id === event.id)
        if (!duplicate) {
          events.push(event)
          broadcast(event)
        }
        send(socket, ['OK', event.id, true, ''])
        return
      }

      if (messageType === 'REQ') {
        const subscriptionId = String(rest[0])
        const filters = rest.slice(1).filter((filter): filter is TestRelayFilter =>
          typeof filter === 'object' && filter !== null && !Array.isArray(filter))
        subscriptions.get(socket)?.set(subscriptionId, filters)
        const matched = new Map<string, TestRelayEvent>()
        for (const filter of filters) {
          for (const event of events) {
            if (matchesFilter(event, filter)) matched.set(event.id, event)
          }
        }
        const ordered = [...matched.values()].sort((left, right) => left.created_at - right.created_at)
        const limit = filters.reduce<number | undefined>((found, filter) =>
          typeof filter.limit === 'number' ? Math.min(found ?? Number.POSITIVE_INFINITY, filter.limit) : found, undefined)
        ;(limit === undefined ? ordered : ordered.slice(-limit)).forEach((event) => {
          send(socket, ['EVENT', subscriptionId, event])
        })
        send(socket, ['EOSE', subscriptionId])
        return
      }

      if (messageType === 'CLOSE') {
        subscriptions.get(socket)?.delete(String(rest[0]))
      }
    })
    socket.on('close', () => { subscriptions.delete(socket) })
  })

  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    url: `ws://127.0.0.1:${port}`,
    events,
    close: () => new Promise<void>((resolve) => {
      for (const socket of subscriptions.keys()) socket.terminate()
      server.close(() => resolve())
    }),
  }
}
