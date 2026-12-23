import QRCode from 'qrcode'
import { addItem, db, initClock, randomHex, setField } from './db'
import { createSync, type Status, type Turn } from './sync'
import './style.css'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/** Kopplungsgeheimnis: steht nur im #-Teil des Links, der nie an den Webserver geht. */
function loadSecret(): string {
  const stored = localStorage.getItem('einkauf.secret')
  const fromLink = /[#&]k=([0-9a-f]{32})/.exec(location.hash)?.[1]
  if (location.hash) history.replaceState(null, '', location.pathname)
  let secret = stored
  if (fromLink && fromLink !== stored &&
      (!stored || confirm('Dieses Gerät neu koppeln? Die Listen beider Geräte werden zusammengeführt.'))) {
    secret = fromLink
  }
  secret ||= randomHex(16)
  localStorage.setItem('einkauf.secret', secret)
  return secret
}

async function render() {
  const items = (await db.items.toArray())
    .filter(i => !i.deleted.v)
    .sort((a, b) => Number(a.done.v) - Number(b.done.v) || a.name.v.localeCompare(b.name.v, 'de'))
  $('list').replaceChildren(...items.map(item => {
    const li = document.createElement('li')
    li.className = item.done.v ? 'done' : ''
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = item.done.v
    box.onchange = () => change(setField(item.id, 'done', box.checked))
    const name = document.createElement('span')
    name.textContent = item.name.v
    label.append(box, name)
    const qty = document.createElement('input')
    qty.className = 'qty'
    qty.value = item.qty.v
    qty.placeholder = 'Menge'
    qty.setAttribute('aria-label', `Menge für ${item.name.v}`)
    qty.onchange = () => change(setField(item.id, 'qty', qty.value.trim()))
    const del = document.createElement('button')
    del.textContent = '✕'
    del.setAttribute('aria-label', `${item.name.v} löschen`)
    del.onclick = () => change(setField(item.id, 'deleted', true))
    li.append(label, qty, del)
    return li
  }))
}

function showStatus(s: Status) {
  const el = $('status')
  el.className = s.peers ? 'ok' : s.error ? 'bad' : ''
  el.textContent = s.peers ? `Verbunden${s.path ? ` (${s.path})` : ''}`
    : s.error ?? 'Warte auf das andere Gerät …'
  $('details').textContent =
    `Vermittlung: ${s.relays} Relays erreichbar · letzter Abgleich: ` +
    (s.lastSync?.toLocaleTimeString('de-DE') ?? '–')
}

let sync: ReturnType<typeof createSync>

async function change(op: Promise<any>) {
  const item = await op
  if (item) sync.push([item])
  await render()
}

async function start() {
  const secret = loadSecret()
  await initClock()
  await render()
  sync = createSync(secret, showStatus, render)
  navigator.storage?.persist?.()

  $<HTMLFormElement>('add').onsubmit = e => {
    e.preventDefault()
    const name = $<HTMLInputElement>('name')
    const qty = $<HTMLInputElement>('qty')
    if (!name.value.trim()) return
    change(addItem(name.value.trim(), qty.value.trim()))
    name.value = qty.value = ''
    name.focus()
  }

  const link = `${location.origin}${location.pathname}#k=${secret}`
  $('pair').onclick = async () => {
    await QRCode.toCanvas($<HTMLCanvasElement>('qr'), link, { width: 240, margin: 2 })
    $<HTMLDialogElement>('dialog').showModal()
  }
  $('copy').onclick = () => navigator.clipboard.writeText(link)
  $('reconnect').onclick = () => sync.reconnect()

  const turn: Turn | null = JSON.parse(localStorage.getItem('einkauf.turn') || 'null')
  const form = $<HTMLFormElement>('turn')
  const field = (n: string) => form.elements.namedItem(n) as HTMLInputElement
  if (turn) { field('urls').value = turn.urls; field('username').value = turn.username; field('credential').value = turn.credential }
  form.onsubmit = e => {
    e.preventDefault()
    const urls = field('urls').value.trim()
    if (urls) localStorage.setItem('einkauf.turn', JSON.stringify(
      { urls, username: field('username').value, credential: field('credential').value }))
    else localStorage.removeItem('einkauf.turn')
    sync.reconnect()
  }

  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('./sw.js')
}

start()
