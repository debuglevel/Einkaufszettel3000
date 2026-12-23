import Dexie, { type Table } from 'dexie'
import { createClock, isItem, mergeItem, sameItem, type Item } from './merge'

class DB extends Dexie {
  items!: Table<Item, string>
  constructor() {
    super('einkaufszettel')
    this.version(1).stores({ items: 'id' })
  }
}
export const db = new DB()

export const randomHex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('')

let device = localStorage.getItem('einkauf.device')
if (!device) localStorage.setItem('einkauf.device', (device = randomHex(6)))
const clock = createClock(device)

export async function initClock() {
  await db.items.each(i => [i.name, i.qty, i.done, i.deleted].forEach(f => clock.observe(f.ts)))
}

const stamp = <T>(v: T) => ({ v, ts: clock.next() })

export async function addItem(name: string, qty: string): Promise<Item> {
  const item: Item = {
    id: randomHex(16),
    name: stamp(name), qty: stamp(qty), done: stamp(false), deleted: stamp(false),
  }
  await db.items.put(item)
  return item
}

export async function setField<K extends 'name' | 'qty' | 'done' | 'deleted'>(
  id: string, key: K, value: Item[K]['v'],
): Promise<Item | undefined> {
  return db.transaction('rw', db.items, async () => {
    const item = await db.items.get(id)
    if (!item) return
    const next = { ...item, [key]: stamp(value) } as Item
    await db.items.put(next)
    return next
  })
}

/** Übernimmt fremde Einträge; liefert die Anzahl der tatsächlich geänderten. */
export async function applyRemote(incoming: unknown): Promise<number> {
  if (!Array.isArray(incoming)) return 0
  return db.transaction('rw', db.items, async () => {
    let changed = 0
    for (const item of incoming.filter(isItem)) {
      for (const f of [item.name, item.qty, item.done, item.deleted]) clock.observe(f.ts)
      const local = await db.items.get(item.id)
      const merged = mergeItem(local, item)
      if (!local || !sameItem(local, merged)) { await db.items.put(merged); changed++ }
    }
    return changed
  })
}
