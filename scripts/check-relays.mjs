/**
 * Checks which public relays accept and return kind 30078 (NIP-78) events
 * (SPEC §6.2, TODO Task 3). Run manually: npm run check:relays
 * Publishes one short-lived test event per relay (1-hour expiration, random
 * topic) and reads it back. Never run automatically in CI or tests.
 */
import { SimplePool } from 'nostr-tools/pool'
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure'

const RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://nostr.mom',
  'wss://nostr.wine',
  'wss://relay.nostr.band',
]

const pool = new SimplePool()
const topic = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
const secretKey = generateSecretKey()

const event = finalizeEvent({
  kind: 30078,
  tags: [['d', 'check'], ['t', topic], ['expiration', String(Math.floor(Date.now() / 1000) + 3600)]],
  content: JSON.stringify({ ops: [] }),
  created_at: Math.floor(Date.now() / 1000),
}, secretKey)

const results = new Map()
for (const relay of RELAYS) {
  try {
    const publications = pool.publish([relay], event)
    await Promise.race([
      Promise.all(publications),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000)),
    ])
    results.set(relay, 'published')
  } catch (cause) {
    results.set(relay, `publish failed: ${String(cause).slice(0, 120)}`)
  }
}

await new Promise((resolve) => setTimeout(resolve, 1500))

for (const relay of RELAYS) {
  try {
    const events = await pool.querySync([relay], { kinds: [30078], '#t': [topic] }, { maxWait: 6000 })
    const published = results.get(relay) ?? 'unknown'
    const readable = events.length > 0 ? 'read back' : 'not read back'
    console.log(`${relay}: ${published}, ${readable}`)
  } catch (cause) {
    console.log(`${relay}: ${results.get(relay)}, read failed: ${String(cause).slice(0, 120)}`)
  }
}

pool.close(RELAYS)
process.exit(0)
