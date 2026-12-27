# Einkaufszettel3000 — Specification

Mobile-first, local-first shopping list PWA. **All UI text is German. Code, comments and commit messages are English.**

This file is the single source of truth. Work through the phases in §15 in order. If something here is ambiguous or impossible, stop and ask; do not invent a different architecture.

---

## 1. Hard constraints

- TypeScript (`strict: true`), React, Vite. No `any` in committed code.
- Static hosting on GitHub Pages, deployed by GitHub Actions. **No backend, no database server, no proxy.**
- Installable PWA on Android (no Play Store, no TWA). Also works in desktop browsers.
- Fully usable offline. Every user action writes to the local database first and never waits for the network.
- No accounts, no passwords. Identity = cryptographic keys on the device.
- No analytics, no tracking, no third-party scripts or web fonts loaded at runtime.

## 2. Stack

| Concern | Choice |
|---|---|
| Build | Vite, `base: './'` |
| UI | React 19, function components, Tailwind CSS v4 utilities; light/dark theming via CSS custom properties (`data-theme` + `@custom-variant dark`) |
| Routing | React Router `HashRouter` (GitHub Pages has no SPA fallback) |
| Storage | Dexie 4 + `dexie-react-hooks` (`useLiveQuery`) |
| Signing, relay access, key wrapping | `nostr-tools` 2.x |
| Symmetric encryption, hashing | Web Crypto (AES-GCM, HKDF, SHA-256) |
| Live P2P | `trystero` 0.27 (WebRTC, Nostr signalling) |
| PWA | `vite-plugin-pwa` (Workbox) |
| QR | `qrcode` to render. Joining uses the phone camera opening a link; no in-app scanner needed |
| Validation | `zod` for **everything** received from network, links, imports or external APIs |
| Tests | Vitest, React Testing Library, `fake-indexeddb`, Playwright |
| Quality | ESLint (typescript-eslint strict), Prettier |

Use the latest stable versions available, commit `package-lock.json`. Before using a library API, read its type definitions in `node_modules`; do not rely on memory.

Verified API usage:

```ts
import { joinRoom } from 'trystero'
const room = joinRoom({ appId, password, turnConfig, relayConfig: { urls } }, roomId)
const action = room.makeAction<Payload>('ops')
action.onMessage((data, { peerId }) => {})
action.send(data, { target: peerId })
room.onPeerJoin(({ peerId }) => {}); room.onPeerLeave(({ peerId }) => {})
room.onError(e => {})          // e.code === 'peer-connect-failed', e.turnConfigured
await room.leave()

import { finalizeEvent, verifyEvent, generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { SimplePool } from 'nostr-tools/pool'   // publish, querySync, subscribeMany, listConnectionStatus
import * as nip44 from 'nostr-tools/nip44'      // nip44.v2.utils.getConversationKey, v2.encrypt, v2.decrypt
```

## 3. Architecture

```
src/
  domain/     pure TypeScript: types, ops, reducers, HLC, permissions, quantity math,
              categorisation, ranking. No React, Dexie, network or browser globals.
  data/       Dexie schema and repositories
  crypto/     keys, signing, encryption, key wrapping
  sync/       SyncEngine + transports (TrysteroTransport, NostrMailboxTransport)
  providers/  product data and store providers
  features/   one folder per feature: components, hooks, styles
  ui/         shared presentational components
  lib/        logger, small helpers
```

Dependency direction: `features -> (data, sync, providers) -> domain`. `domain` imports nothing from other layers. Enforce with an ESLint `no-restricted-imports` rule.

```ts
interface SyncTransport {
  readonly name: string
  start(group: GroupContext): Promise<void>
  stop(): Promise<void>
  publish(ops: SignedEvent[]): Promise<void>
  onReceive(handler: (ops: SignedEvent[]) => void): () => void
  status(): TransportStatus
}
```

A database backend may be added later as another `SyncTransport`. Do not build one now.

## 4. Data model: signed operation log

State is never synced directly. Every change is an immutable, signed **operation**. State is computed by folding operations. This gives conflict-free merging and the item history for free.

### 4.1 Envelope

Each op is a Nostr event object used only as a signed container (**never published in clear text**):

```ts
// finalizeEvent({ kind: 9900, created_at, tags: [], content: JSON.stringify(body) }, deviceSecretKey)
type OpBody = {
  groupId: string
  seq: number        // per device and group, starts at 1, no gaps
  hlc: string        // "<ms:15 digits>-<counter:6 digits>-<devicePub>"
  type: OpType
  payload: unknown   // zod schema per type
}
```

`event.pubkey` identifies the device, `event.id` identifies the op. Reject ops with invalid signature, unknown group, unauthorised device or invalid payload.

**Hybrid logical clock:** `next()` = max(wall clock, last seen) with a counter; `observe(hlc)` on every received op. Quarantine (store, do not apply yet) ops more than 24 h in the future.

### 4.2 Data ops

| type | payload |
|---|---|
| `list.create` / `list.update` / `list.delete` | `{listId, name?, emoji?, color?}` |
| `item.create` | `{itemId, listId, name, qty, note?, categoryId, productRef?, source?}` |
| `item.update` | `{itemId, fields: partial of name, listId, qty, atHome, note, categoryId, productRef}` |
| `item.check` / `item.uncheck` | `{itemId, storeId?, geo?: {lat, lon, accuracy}}` |
| `item.delete` / `item.restore` | `{itemId}` |
| `chat.message` | `{messageId, text}` (max 2000 chars) |
| `profile.set` | `{memberId, name?, avatar?}` |
| `device.rename` | `{devicePub, name}` |
| `category.override` | `{nameKey, categoryId}` |
| `availability.set` | `{nameKey, chainId, storeId?, status: 'available' \| 'unavailable', price?, aisleHint?}` |

Fold rules: **last writer wins per field**, ordered by `hlc`. `done` and `deleted` are fields too. Folding must be commutative and idempotent (test with shuffled and duplicated input).

```ts
type Quantity = { amount: number; unit: 'Stück' | 'g' | 'kg' | 'ml' | 'l' | 'Packungen' | 'Dose' | 'Flasche' | 'Bund' }
type ImportSource = { kind: 'recipe'; url?: string; title: string; importedAt: string }
```

### 4.3 Sync protocol

A version vector `{[devicePub]: highestContiguousSeq}` describes what a device has. On peer connect, both send their vector, then send the missing ops in chunks. New local ops are broadcast immediately.

## 5. Groups, identity, roles, security

### 5.1 Terms

- **Group** ("SocialGroup", e.g. "Fachschaft Huwi", "WG", "Privat"): own members, lists, chat, keys.
- **Member**: a person in a group (`memberId`, random). Has name and avatar.
- **Device**: one browser installation belonging to a member. **A separate secp256k1 key pair per group**, generated locally. Secret keys never leave the device. Each device has a name (e.g. "Smartphone").
- **Group key (epoch key)**: random 32 bytes encrypting all group traffic. Replaced on every removal (`epoch + 1`).

"Privat" is a normal group, created automatically on first start.

### 5.2 Control chain (the source of truth for membership and roles)

There is no server to enforce rules, so **every client verifies every rule itself**. Membership changes are a hash-linked chain of signed events:

```ts
// content of a signed event, kind 9901
type ControlBody = { groupId: string; prevId: string | null; epoch: number; type: ControlType; payload: unknown }
```

`groupId` = event id of the `genesis` entry (self-certifying). The genesis entry names the owner member and their first device (the signer). `genesis` uses `groupId: ''` in its own body.

Types: `genesis`, `group.rename`, `member.add`, `member.remove`, `member.role`, `owner.transfer`, `device.add`, `device.remove`, `invite.create`, `invite.revoke`.

### 5.3 Permissions

A role belongs to a member; all their devices have it.

| Action | owner | admin | member |
|---|:-:|:-:|:-:|
| Lists, items, chat, availability, category overrides | yes | yes | yes |
| Own profile, rename own devices | yes | yes | yes |
| Add / remove **own** devices, leave group | yes* | yes | yes |
| Invite persons, approve join requests | yes | yes | no |
| Remove a `member` (and their devices) | yes | yes | no |
| Remove an `admin`, promote / demote | yes | no | no |
| Transfer ownership, rename group | yes | no | no |

\* The owner must transfer ownership before leaving. Nobody can remove the owner.

`profile.set` is only valid for the signer's own `memberId`, `device.rename` only for the signer's own devices. A validator function `canApply(state, signerDevice, entry)` implements this table and is unit-tested for every cell, including forbidden ones.

### 5.4 Conflicts in the control chain

Two admins may act while offline, creating a fork. Resolve deterministically at the fork point:

1. Rank each signer by role **as of the fork point** (owner 3, admin 2, member 1). The branch containing the highest rank wins.
2. Tie: longer branch wins.
3. Tie: branch whose first entry has the smaller event id wins.

The losing author's client re-creates its change on top of the winner if it is still permitted. This ensures a removed member or admin cannot undo their removal by forging an older branch.

### 5.5 Key rotation on removal

`member.remove` (including leaving the group, where the signer is the target) and `device.remove` contain:

```ts
{ targetId, cutoffs: { [removedDevicePub]: lastAcceptedSeq }, wrappedKeys: { [remainingDevicePub]: nip44Ciphertext } }
```

- The new epoch key is NIP-44-encrypted (signer key → recipient device key) for every remaining device.
- Data ops from removed devices with `seq > cutoff` are rejected forever.
- After switching epochs, every device rejoins the live room and republishes its ops under the new key. The signer also publishes an archive of all ops it holds (so history survives).
- Devices that missed several epochs follow the chain: the key of epoch *n* reveals the entry creating *n+1*.

### 5.6 Limits (show the first two in the UI when removing someone)

- A removed person keeps everything they already received. Removal protects only future data.
- A stolen, still-unlocked device has all rights of its member until removed. Removal of a lost device should be done by an admin or the owner.
- A stolen **owner** device cannot be removed reliably: create a new group.
- If all owner devices are lost, the group can no longer be administered by an owner. Prompt the owner to add a second device.
- Keys are stored in IndexedDB unencrypted; protection relies on the device lock. Never log keys or links.
- The hosted code is trusted: protect the GitHub account with 2FA. Set a strict Content-Security-Policy.

## 6. Transports

Derive from the epoch key with HKDF-SHA-256 (distinct `info` strings): `payloadKey`, `roomPassword`, `roomId`, `mailboxTopic`.

### 6.1 Live: Trystero

One room per group and epoch. After `onPeerJoin`, both sides send a signed `hello {roomId, peerId, devicePub, controlHead}`. Ignore all other messages from peers that are not a current, authorised device. Then exchange control chain, version vectors and missing ops. Offer a TURN server setting (url, user, password), stored locally.

### 6.2 Store-and-forward: Nostr mailbox

So the app syncs when no other device is online.

- Event kind **30078** (NIP-78). Content = AES-GCM (random IV) of `{control?: SignedEvent[], ops: SignedEvent[]}` with `payloadKey`, plaintext at most 24 KB per chunk.
- Tags: `['d', '<chunkIndex>']`, `['t', mailboxTopic]`, `['expiration', now + 90 days]`.
- Outer signature: a random key per device and epoch (stored), so relays cannot link groups. Authenticity comes from the inner signatures.
- Each device publishes **only its own ops** (except the archive in §5.5, whose `d` tags are `a<chunkIndex>`). Replaceable events mean only changed chunks are re-sent.
- Publish 5 s after the last change (debounce), and on `visibilitychange` to hidden. Republish everything if older than 7 days.
- Read on app start, on return to foreground, on reconnect, and subscribe while open: `{kinds:[30078], '#t':[topic]}`.
- Control entries are published under the topic of the epoch they were signed in.
- Use at least 4 relays, configurable. Defaults to try: `wss://relay.damus.io`, `wss://nos.lol`, `wss://relay.primal.net`, plus one more. **Write a script that checks each accepts and returns kind 30078 and report the results.**
- Relays are best effort: they may delete or reject data. Local data is authoritative. Show "noch nicht gesendet" while ops are unconfirmed by any relay.

## 7. Invitations

Two actions, both as QR code **and** link (with Web Share API button):

- **„ein weiteres Gerät von mir hinzufügen“** (any member, for themselves)
- **"Jemanden einladen"** (owner/admin)

Link: `<appUrl>#/join/<base64url({groupId, secret, kind: 'device'|'person', expiresAt})>`. It never contains the group key.

1. The inviter appends `invite.create {inviteId: hash(secret), kind, memberId?, expiresAt, maxUses}`. Defaults: 7 days, 1 use. For persons allow multi-use (e.g. 20 for a Fachschaft).
2. The joiner enters their name (persons only) and a device name, generates a key pair and sends a join request encrypted with a key derived from `secret`, via a Trystero room and the mailbox topic derived from `secret`.
3. A device allowed to approve shows "X möchte beitreten" with a 4-character code derived from the joiner's public key; the joiner sees the same code. **Manual confirmation always.** The approver may process this later.
4. The approver appends `member.add` or `device.add` and returns a welcome, NIP-44-encrypted to the joiner: control chain and current epoch key. It then publishes an op archive under the current epoch.
5. The joiner verifies that the chain's genesis id equals `groupId`.

Show a clear pending state: „Jemand aus der Gruppe muss dich unter „Gruppe“ bestätigen. Zeige ihm den folgenden Code, damit er weiß, dass wirklich du es bist: <code>“. The approver may process the request later.

## 8. Features

### 8.1 Navigation

Bottom bar: **Liste**, **Chat**, **Gruppe**, **Mehr** (settings, stores, import, Technik). Group switcher in the header.

### 8.2 Lists

A group has several lists (e.g. "Sommerfest", "Helfifest", "Cocktail-Stand", "Burger-Stand"). A filter sheet with checkboxes chooses which are shown, plus "Alle" and "Keine". The selection is per device. With several lists shown, tiles carry a list colour marker. New items go to a selectable target list (default: last used).

### 8.3 Adding items

One input line. Suggestions appear while typing, **from local data only**, ranked by: match quality (prefix > word start > substring > fuzzy), then `purchaseCount` with recency decay, then built-in catalogue. Ship a German starter catalogue (≥ 300 generic items with category, emoji, default unit).

After choosing: quantity chooser with chips (1–5 Stk; 100/200/300/400/500 g; 1 kg; 1 l …), free numeric input, unit selector. Last used quantity is preselected. Parse "300g Mehl" and "2 x Milch". Adding an existing open item offers to increase its quantity.

### 8.4 Overview

- Tiles showing emoji/symbol, name, quantity to buy. Optional brand picture only if the user picked a product.
- Sort: by category (default, = aisle order), A–Z, recently added, manual.
- Search field filters the overview.
- Checking removes the tile with a short animation and a **"Rückgängig"** snackbar. A collapsed "Zuletzt abgehakt" section restores items later.
- Tap behaviour setting: `Tippen = abhaken` or `Tippen = Details`. Also switchable via a quick toggle in the header.
- Long press (and a keyboard/screen-reader accessible "⋯" alternative) opens: Details, Abhaken, Löschen.

### 8.5 Detail view

Name, quantity, unit, **"Noch zuhause"** (same unit family), note, list, category, "Gekauft" button, product variants (§10), import source link, and at the very bottom a **collapsed "Verlauf"**: who added / changed / checked / deleted it, on which device, date and time.

`toBuy = max(0, qty − atHome)`; convert g↔kg and ml↔l; incompatible units are not offered. Tile shows `toBuy`; if 0, show "genug zuhause" in a muted style and keep the item until the user checks or deletes it. `atHome` belongs to this item only; there is no pantry inventory.

### 8.6 Categories

Categories have id, German name, emoji, store types and default sort order: Obst & Gemüse, Backwaren, Fleisch & Wurst, Fisch, Milch & Käse, Eier, Nudeln Reis & Getreide, Konserven & Saucen, Gewürze & Backen, Süßes & Snacks, Getränke, Tiefkühl, Drogerie, Haushalt & Reinigung, Baby, Tier, Sonstiges. Cross-cutting tags: `Kühltheke`, `Tiefkühl` (filter chips).

Classification order: group override → learned exact name → dictionary longest match, including German compounds (head word) → Sonstiges. Required test cases: `Lachs` and `Lachsfilet` → Fisch + Kühltheke; `Lachsschinken` → Fleisch & Wurst; `Fischstäbchen` → Tiefkühl; `Waschsoda` → Haushalt & Reinigung; `Kokosmilch` → Konserven & Saucen. Changing a category saves a `category.override`.

### 8.7 Members and presence

Group screen lists members with avatar, role, and their devices. Each device has a **green dot (connected) or red dot (not connected)**. A member's avatar carries a green dot if **any** of their devices is connected. Add text labels ("online"/"offline") for accessibility. "Connected" means a live Trystero connection with a verified hello; heartbeat every 15 s, offline after 40 s. Also show "zuletzt gesehen".

Avatar: emoji + background colour, or a photo resized client-side to 96×96 WebP (max 16 KB).

### 8.8 Chat

One simple text chat per group: avatar, name, time, "noch nicht gesendet" state, unread badge. No attachments, editing or push notifications.

### 8.9 Technik view

Per group: relays configured/connected (per relay), Trystero room peers with connection path (local / direct / TURN, via `RTCPeerConnection.getStats()`), device public key (shortened), epoch, ops count per type, pending ops, database size (`navigator.storage.estimate()` and row counts), persistent-storage state, **last sync time** per transport, app version and commit hash. Buttons: "Neu verbinden", "Jetzt synchronisieren", "Diagnose kopieren" (without secrets).

### 8.10 Settings and data safety

Theme (System/Hell/Dunkel), tap behaviour, relays, TURN, log level. Call `navigator.storage.persist()`. Export/import a JSON backup (warn that it contains keys; offer passphrase encryption).

## 9. Stores

- Chains: REWE, ALDI, Lidl, Kaufland, dm (extensible). Each has a store type (supermarket, drugstore). The user marks chains as "oft" or "selten" and can pick concrete branches.
- Branch search: OpenStreetMap **Overpass API** around a home location (entered or from GPS). One small query, cache results for months, never poll, show "© OpenStreetMap-Mitwirkende".
- GPS: only after the user enables it. If within ~100 m (and accuracy permits) of a saved branch, suggest switching to that store view. Never switch silently. Position stays in the group data only if "Standort beim Abhaken speichern" is on (**default off**, with explanation that group members can see it).
- **Store view** ("Ich gehe zu ALDI"): items grouped and ordered by that branch's aisle order (user can drag categories; default: produce first, packaged food, then drugstore).
- Availability is incomplete, so use three states: **verfügbar** (learned or provider), **unbekannt** (matches the store type), **nicht verfügbar** (explicitly reported, or category not sold by this store type). Show the first two (unknown marked "?"); collapse the third under "Hier eher nicht". Never silently hide an item.
- Planning: each item shows chips of chains where it is known to be available, with last seen date and price.

**Learning (source C):** checking an item while a store view is active writes `availability.set` with timestamp. Detail view offers "Hier nicht gefunden". Newer observations override older ones.

## 10. Product providers

```ts
interface ProductProvider {
  id: string
  search(query: string, ctx: { chainId?: string; signal: AbortSignal }): Promise<ProductVariant[]>
  byBarcode?(ean: string): Promise<ProductVariant | null>
}
type ProductVariant = {
  providerId: string; ean?: string; name: string; brand?: string; isStoreBrand?: boolean
  imageUrl?: string; amount?: string; price?: { value: number; currency: 'EUR'; observedAt: string }
  chainIds: string[]; productUrl?: string; attribution: string
}
```

A registry merges results from all enabled providers; the UI knows nothing about specific providers. In the detail view the **generic item is always shown first**, variants below.

- `LearnedProvider` (C): from group history and `availability.set`.
- `OpenFactsProvider` (A): Open Food Facts, Open Beauty Facts, Open Products Facts. **Search only on explicit user action or on opening the detail view, never per keystroke** (the search endpoint is limited to 10 requests/min). Cache responses and images in IndexedDB/Cache Storage for offline use. Show attribution (ODbL data, CC BY-SA images). Store data there is patchy: never treat absence as "not available". Verify CORS in the browser before building on an endpoint.
- Preload: for items on the list, fetch variants in the background (rate-limited queue) while online, so images are available in the shop.

## 11. Recipe import (no proxy)

Reference format: <https://sites.google.com/getbring.com/bring-import-dev-guide/web-to-app-integration> (schema.org `Recipe`).

Parse both **JSON-LD** and **microdata**. Input paths, all leading to the same parser:

1. Enter URL: try `fetch`. Most sites will be blocked by CORS; then explain and offer the other paths.
2. Paste page source, or paste the ingredient text (one per line).
3. Android share target (`share_target`, GET) receiving URL or selected text.
4. A "In Einkaufszettel3000 übernehmen" bookmarklet that extracts the recipe on the page and opens the app with the data in the URL fragment (mainly for desktop).

**Review screen (nothing is added automatically):** checkbox per ingredient, editable name, amount, unit; servings scaler; target group and list. Each created item stores `source: ImportSource`; the detail view links to it. Parse with `DOMParser`, never insert imported HTML into the page, allow only `http(s)` links.

## 12. Design

Mobile-first (360 px width), touch targets ≥ 48 px, one-handed use, input and primary actions near the bottom. Clean but playful: rounded tiles, category colour accents, emoji symbols, small check-off animation, friendly empty states. Respect `prefers-reduced-motion` and safe-area insets. Light and dark theme via CSS custom properties, WCAG AA contrast. Do not convey state by colour alone. The design tokens live in `src/index.css`: `data-theme`-switched custom properties mapped into Tailwind color tokens via `@theme inline`, category accent colours, and shared primitives (`.btn`, `.card`, `.field`, `.chip`, `.overlay`). Screens are styled with Tailwind utilities; CSS Modules are no longer used.

## 13. Logging

`createLogger(namespace)` with levels debug/info/warn/error, console output with timestamp and namespace (`sync`, `p2p`, `relay`, `ops`, `crypto`, `import`, `geo`). Required info logs: peer connected, connection lost, relay connected/lost, item added/checked/deleted (by whom), chat message received (**without text**), join request, member removed, key rotated, sync finished (counts, duration). Never log keys, invite links, message text or coordinates.

## 14. Quality, CI, deployment

- Small single-purpose modules (guideline: ≤ 200 lines per file, ≤ 40 per function), descriptive names, no dead code, errors handled and shown to the user in German.
- Unit tests for all of `domain/` and `crypto/`.
- Playwright: two browser contexts against a **small local Nostr relay** in `test/relay.ts` (implements REQ, EVENT, CLOSE, EOSE, stores events, filters by kind and `#t`). Relay URLs are overridable for tests. Launch Chromium with `--disable-features=WebRtcHideLocalIpsWithMdns`. Tests never contact public relays.
- GitHub Actions workflow on push to `main`: `npm ci` → lint → typecheck → unit tests → build → Playwright → deploy to Pages (`actions/configure-pages`, `upload-pages-artifact`, `deploy-pages`; permissions `pages: write`, `id-token: write`). Pull requests run everything except deploy.
- PWA: manifest (name "Einkaufszettel3000", short_name "Einkauf3000", `display: standalone`, 192/512 and maskable icons), precached app shell, "Neue Version verfügbar" prompt.
- README in German: setup (Settings → Pages → Source "GitHub Actions"), installation on Android, privacy notes.
- Note: all project pages on `<user>.github.io` share one origin; recommend a custom domain or an account without other sites.

## 15. Phases

Every phase ends with: lint, typecheck, tests and build green; app deployable; acceptance criteria demonstrated by a test where possible; a short note in `PROGRESS.md`. **Start the next phase automatically.**

| # | Phase | Acceptance criteria |
|---|---|---|
| 0 | Scaffold, layers, logger, lint, CI, Pages, PWA shell, themes | Empty app is live, installable on Android, opens offline |
| 1 | `domain`: signed ops, HLC, fold, quantity math | Shuffled/duplicated ops give identical state; bad signatures rejected |
| 2 | One local list: add, tiles, check, undo, delete, Dexie | Survives reload and works offline |
| 3 | Early live sync: `SyncEngine`, Trystero transport, pairing by QR/link, version vectors, connection status, TURN setting | Two contexts converge after offline edits; verified by the user on PC and phone |
| 4 | Quantity chooser, "noch zuhause", detail view, history | 500 g − 200 g shows 300 g; history names actor, device, time |
| 5 | Suggestions, catalogue, ranking | Frequently bought items rank first |
| 6 | Categories, grouping, sorting, search, tags | All cases of §8.6 pass |
| 7 | Tap setting, long press, settings | Both tap modes work; menu reachable without long press |
| 8 | Multiple groups and lists, list filter (local only) | "Alle"/"Keine"/single selection work |
| 9 | Control chain, roles, key derivation (no network) | Permission table and fork rules fully tested; forged branch loses |
| 10 | Replace pairing secret with group keys and control chain; "weiteres Gerät hinzufügen" (QR, link, confirmation) | Only authorised devices can sync; a new device receives the full history after approval |
| 11 | Nostr mailbox | Device B receives changes while A is closed |
| 12 | Invite persons, roles UI, removal, key rotation | Removed member receives nothing new; others keep history |
| 13 | Profiles, avatars, device names, presence dots | Dots follow connect/disconnect within 40 s |
| 14 | Chat | Messages arrive live and via mailbox; unread badge |
| 15 | Technik view, logging review, backup export/import | All values of §8.9 visible |
| 16 | Stores, branches, GPS suggestion, store view, aisle order, learning (C) | Store view follows §9 three states |
| 17 | Provider registry, LearnedProvider, OpenFactsProvider (A), images offline | Cached images visible offline; fake third provider plugs in without UI changes |
| 18 | Recipe import | JSON-LD and microdata fixtures import via review screen; source link works |
| 19 | Feature toggles per social group | Owner/admin can enable/disable optional features per group (chat, recipe import, store view & availability learning, external product search). All features enabled by default; off features hide their UI and reject their ops on fold |

Optional features can be toggled per social group by owner/admin via a `group.feature.set` control op (permission checked against the control chain). All flags default to `true` on new groups. When a feature is off, its entry points are hidden in the UI and its operations are rejected during fold with reason `feature-disabled`, so a disabled feature stays off for every member of the group.

**Temporary pairing (Phases 3–9).** There is no control chain yet: one default group, a random pairing secret in the link fragment (`#/pair/<secret>`), `groupId` = SHA-256 of the secret, and every device knowing the secret is accepted. The secret takes the place of the epoch key for the §6.1 derivations. Ops are signed from the start. Keep this logic in one module; Phase 10 deletes it. Data created before Phase 10 is test data: Phase 10 may wipe it after telling the user. Additional groups from Phase 8 stay local until Phase 10.

## 16. Out of scope

Push notifications, payments, budgets, pantry inventory, indoor navigation, barcode scanning, iOS-specific work, database backend.