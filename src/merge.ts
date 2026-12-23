/** Ein Feld mit Zeitstempel: Beim Abgleich gewinnt pro Feld der neuere. */
export type Field<T> = { v: T; ts: string }

export type Item = {
  id: string
  name: Field<string>
  qty: Field<string>
  done: Field<boolean>
  deleted: Field<boolean>
}

const KEYS = ['name', 'qty', 'done', 'deleted'] as const

/**
 * Hybride logische Uhr: folgt der Geräteuhr, läuft aber nie rückwärts und
 * liegt immer hinter allem, was schon gesehen wurde (schützt vor schiefen Uhren).
 */
export function createClock(device: string, now: () => number = Date.now) {
  let ms = 0
  let n = 0
  return {
    next(): string {
      const t = now()
      if (t > ms) { ms = t; n = 0 } else n++
      return `${String(ms).padStart(15, '0')}-${String(n).padStart(6, '0')}-${device}`
    },
    observe(ts: string): void {
      const [m, c] = ts.split('-').map(Number)
      if (m > ms || (m === ms && c > n)) { ms = m; n = c }
    },
  }
}

/** Führt zwei Stände eines Eintrags zusammen. Reihenfolge der Argumente ist egal. */
export function mergeItem(a: Item | undefined, b: Item): Item {
  if (!a) return b
  const out: Item = { ...a }
  for (const k of KEYS) {
    if (b[k].ts > a[k].ts) (out as any)[k] = b[k]
  }
  return out
}

export function sameItem(a: Item, b: Item): boolean {
  return KEYS.every(k => a[k].ts === b[k].ts)
}

/** Daten vom anderen Gerät nie ungeprüft übernehmen. */
export function isItem(x: any): x is Item {
  const field = (f: any, type: string) =>
    !!f && typeof f.v === type && typeof f.ts === 'string' && /^\d{15}-\d{6,}-[\w]+$/.test(f.ts)
  return !!x && typeof x.id === 'string' &&
    field(x.name, 'string') && field(x.qty, 'string') &&
    field(x.done, 'boolean') && field(x.deleted, 'boolean')
}
