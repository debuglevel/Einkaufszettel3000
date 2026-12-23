import { joinRoom, getRelaySockets, type Room } from 'trystero'
import { applyRemote, db } from './db'
import type { Item } from './merge'

/** Schnittstelle zur Oberfläche: Für Tauri/iroh später nur diese Datei ersetzen. */
export type Status = {
  peers: number
  relays: number
  path: string
  lastSync?: Date
  error?: string
}
export type Turn = { urls: string; username: string; credential: string }

export function createSync(secret: string, onStatus: (s: Status) => void, onData: () => void) {
  let room: Room | undefined
  let send: ((items: Item[], peer?: string) => Promise<void>) | undefined
  let lastSync: Date | undefined
  let error: string | undefined
  let path = ''
  let queue = Promise.resolve()

  const peerIds = () => Object.keys(room?.getPeers() ?? {})

  async function report() {
    const relays = Object.values(getRelaySockets() as Record<string, WebSocket>)
      .filter(s => s.readyState === WebSocket.OPEN).length
    const conn = Object.values(room?.getPeers() ?? {})[0]?.connection
    path = conn ? await connectionPath(conn) : ''
    onStatus({ peers: peerIds().length, relays, path, lastSync, error })
  }

  async function sendAll(peer?: string) {
    await send?.(await db.items.toArray(), peer)
  }

  async function join() {
    // roomId aus dem Geheimnis ableiten, damit es selbst nirgends auftaucht
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('room:' + secret))
    const roomId = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
    const turn: Turn | null = JSON.parse(localStorage.getItem('einkauf.turn') || 'null')
    const relays: string[] | null = JSON.parse(localStorage.getItem('einkauf.relays') || 'null')

    room = joinRoom({
      appId: 'einkaufszettel-prototyp-v1',
      password: secret,
      ...(turn ? { turnConfig: [turn] } : {}),
      ...(relays ? { relayConfig: { urls: relays } } : {}),
    }, roomId)

    const action = room.makeAction<any>('items')
    send = (items, peer) => action.send(items, peer ? { target: peer } : undefined)
    action.onMessage(async data => {
      const changed = await applyRemote(data)
      lastSync = new Date()
      if (changed) onData()
      report()
    })
    room.onPeerJoin(({ peerId }) => {
      error = undefined
      sendAll(peerId) // beide Seiten schicken ihren Stand, danach sind sie gleich
      report()
    })
    room.onPeerLeave(() => report())
    room.onError(e => {
      error = e.code === 'peer-connect-failed'
        ? (e.turnConfigured
          ? 'Verbindung trotz TURN fehlgeschlagen'
          : 'Direkte Verbindung fehlgeschlagen – hier wäre TURN nötig')
        : `${e.code}: ${e.message}`
      report()
    })
  }

  /** Neu verbinden (nach Standby oder Netzwechsel). Aufrufe laufen nacheinander. */
  function reconnect() {
    queue = queue.then(async () => {
      await room?.leave()
      room = undefined
      error = undefined
      await join()
      await report()
    }).catch(e => { error = String(e); report() })
    return queue
  }

  const wake = () => {
    if (document.visibilityState !== 'visible') return
    if (peerIds().length) sendAll() // verpasste Änderungen nachholen
    else reconnect()
  }
  document.addEventListener('visibilitychange', wake)
  window.addEventListener('online', () => reconnect())
  setInterval(report, 3000)
  reconnect()

  return {
    reconnect,
    push: (items: Item[]) => { if (peerIds().length) send?.(items) },
  }
}

/** Ermittelt, ob die Verbindung im LAN, direkt übers Internet oder über TURN läuft. */
async function connectionPath(pc: RTCPeerConnection): Promise<string> {
  const stats = await pc.getStats()
  let pair: any
  stats.forEach((s: any) => {
    if (s.type === 'transport' && s.selectedCandidatePairId) pair = stats.get(s.selectedCandidatePairId)
  })
  if (!pair) stats.forEach((s: any) => {
    if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') pair = s
  })
  if (!pair) return ''
  const types = [stats.get(pair.localCandidateId), stats.get(pair.remoteCandidateId)]
    .map((c: any) => c?.candidateType)
  if (types.includes('relay')) return 'über TURN-Relay'
  if (types.every(t => t === 'host')) return 'direkt im lokalen Netz'
  return types.includes('srflx') ? 'direkt über das Internet' : 'direkt'
}
