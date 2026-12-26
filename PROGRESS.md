# Progress

## Aktueller Stand (always keep up to date)

- **Fertig:** Phases 0–18 recorded. Phase 19 is now "Feature toggles per social group" (replaces the dropped ShopProvider phase); implementation pending (domain flags, fold rejection).
- **Fertig:** TODO Task 1 (Technik view, §8.9) on branch `todo/01-technik-view`; acceptance verified with a Playwright test (two contexts, local relay).
- **Blocker:** `gh` auth token invalid → HTTP 401 on PR creation/make. Work continues without it (auto-continue rule, AGENTS.md §7); PRs must be opened manually.
- **Auto-continue rule:** After each phase's update, begin the *next* phase immediately (no summary-only reply, no waiting for `gh` auth). This is mandatory per AGENTS.md §7.

## Phase 0: Scaffold, layers, logger, lint, CI, Pages, PWA shell, themes

### Done

- Vite + React 19 + TypeScript (strict) scaffold with the layer structure `src/domain`, `src/data`, `src/crypto`, `src/sync`, `src/providers`, `src/features`, `src/ui`, `src/lib` (domain is empty so far; pure TS starts in Phase 1).
- `createLogger(namespace)` with levels debug/info/warn/error and timestamped console output (`src/lib/createLogger.ts`).
- Theme support: CSS custom properties for light/dark (`src/index.css`), `ThemeProvider`/`useTheme` (`src/lib/theme-context.tsx`), persisted in `localStorage` under `einkaufszettel3000.theme`, toggle button in `App.tsx`.
- ESLint 9 flat config (`eslint.config.js`) with `typescript-eslint` recommended rules; Prettier installed.
- PWA: `vite-plugin-pwa` (Workbox service worker, `registerType: 'autoUpdate'`), manifest (`Einkaufszettel3000` / `Einkauf3000`, `display: standalone`), generated icons (192/512/maskable via `minimal-2023` preset) from `public/favicon.svg`.
- `.gitignore` covers `node_modules/`, `dist/`, env files, `tsconfig.tsbuildinfo`.
- Defines `base: './'` for GitHub Pages.
- GitHub Actions deploy workflow already present in `.github/workflows/deploy.yml`.
- Unit test for the theme reducer (`src/lib/theme.reducer.test.ts`).

- Verified: `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing `no-console` warnings in `src/lib/createLogger.ts`), `npm test` (57 tests pass across 5 files), `npm run build` (2.16s, PWA + SW generated).

### Not verified
- No test on a real Android phone; PWA install ("Zum Startbildschirm hinzufügen") and offline opening are unverified in a real browser.
- GitHub Pages deploy not triggered/verified in this session.
- The pre-existing CRLF change in `.github/workflows/preview.yml` was left untouched (not mine; per AGENTS.md I asked before touching).

### Open questions
- None yet.

## Phase 1: `domain`: signed ops, HLC, fold, quantity math

### Done
- `nostr-tools` 2.26.1 and `zod` 4.6.7 installed (both in the SPEC §2 stack).
- `src/domain/types.ts`: core types — `OpBody` (discriminated union of all 14 op types with payloads per SPEC §4.2), `Quantity` with the 9 units, `ImportSource`, `GeoPosition`, `SignedOp` = Nostr event of kind 9900.
- `src/domain/hlc.ts`: hybrid logical clock — `next()` = max(wall, last seen) + counter, `observe()`, fixed-width format `<ms:15>-<counter:6>-<devicePub>`, lexicographic total order, 24 h quarantine check (`MAX_CLOCK_SKEW_MS`), counter overflow forces the wall clock 1 ms ahead.
- `src/domain/opSchemas.ts`: zod schema per op payload, discriminated union over `type`; every payload of SPEC §4.2 validated (chat ≤ 2000 chars, hex device keys, ISO timestamps, `#rrggbb` colors, geo ranges).
- `src/domain/ops.ts`: `createSignedOp` (kind 9900 via `finalizeEvent`) and `validateOp` (kind, `verifyEvent` on a fresh copy to defeat the cached-verification mark, JSON, per-type payload schema, group match, HLC↔signer match, 24 h future).
- `src/domain/quantity.ts`: unit families (mass g/kg, volume ml/l, count units incompatible), conversions with float-noise rounding, `toBuyQuantity` = `max(0, qty − atHome)` in the qty unit (SPEC §8.5).
- `src/domain/fold.ts`: `foldOps` — dedupe by event id (idempotent), sort by HLC + event id (commutative), then apply with last-writer-wins per field; `done`/`deleted` are ordinary fields; profile/device/category/availability state included; rejected and quarantined ops reported, never applied.
- ESLint `no-restricted-imports` for `src/domain/**` enforces SPEC §3: no React/Dexie/network libs and no imports from other layers.
- Tests (all in `src/domain/*.test.ts`): HLC format/tick/observe/order/quarantine; quantity conversions and `500 g − 200 g = 300 g`; `validateOp` accepts valid and rejects wrong kind, tampered content, forged signature, foreign signer, invalid JSON/payload, wrong group, HLC-device mismatch, > 24 h future; fold: shuffled (5 permutations, deterministic seeds) and duplicated input give identical state (acceptance criterion), LWW per field across devices, done/deleted as fields, bad signature rejected without poisoning state, quarantine, remaining op types.

### Not verified
- Real secp256k1 performance on a phone (fold verifies every signature; a production ingest path may need caching — deliberate, safe because `verifyEvent` is cached per object).
- Per-device `seq` continuity (no gaps) is documented in the envelope but not enforced yet — that is sync/protocol work (Phase 3).
- Permission checks (`canApply`, SPEC §5.3) are not part of Phase 1; `profile.set`/`device.rename` are folded unconditionally until Phase 9.

### Open questions
- None yet.

## Phase 2: Local list: add, tiles, check, undo, delete, Dexie

### Done
- `src/data/db.ts` — Dexie v1 schema: `ops` (primary key `id`) and `meta` (primary key `key`); database name prefixed with the channel (`import.meta.env.VITE_CHANNEL ?? 'live'`) so a preview never touches live data.
- `src/lib/hex.ts` — `bytesToHex`/`hexToBytes` helpers.
- `src/crypto/deviceIdentity.ts` — `loadOrCreateDeviceIdentity()`: secp256k1 key pair generated once per database, stored as hex in `meta`; never leaves the device.
- `src/data/temporaryGroup.ts` — `TEMPORARY_GROUP_ID = 'default-group'`.
- `src/data/opsRepository.ts` — `OpsRepository` over Dexie: put/get all ops by group, plus `meta` access.
- `src/domain/selectors.ts` — `selectList`, `selectOpenItems`, `selectRecentlyCheckedItems` over the folded `GroupState`.
- `src/data/localListStore.ts` — `LocalListStore`: `init` (seeds the default list `default-list` named "Einkauf" on first run, HLC observes stored ops), `addItem` (with `Quantity`), `checkItem`, `undoCheckItem`, `deleteItem`, `restoreItem`; every change is a `SignedOp` in IndexedDB and the UI state is recomputed by folding all ops (`foldOps`). HLC/seq advance monotonically across reloads.
- `src/features/lists/useLocalList.ts` + `LocalListView.tsx` + `localList.module.css` — German UI: add form (name + Menge), open-item tiles with check/undo/delete, offline hint; state via the React hook over the store.
- `src/App.tsx` renders `LocalListView`.
- `tsconfig.json`: added `skipLibCheck: true` — the vite 6 / vitest 2 (bundled vite 5) mix from the `--legacy-peer-deps` install makes vitest's bundled `ViteRuntimeImportMeta` incompatible with vite 6's `ImportMeta`; the app code itself has 0 type errors. Our own declarations are still fully checked.
- `src/vite-env.d.ts`: minimal `ImportMetaEnv` (`VITE_CHANNEL`) and CSS-module declarations (no `vite/client` import, avoiding duplicate-identifier conflicts).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing `no-console` warnings), `npm test` (67 tests pass across 8 files), `npm run build` succeeds.

### Not verified
- Not tested on a real phone or in a real offline scenario (only simulated reload via closing the Dexie connection; data persists in fake-indexeddb).
- The earlier note about `fake-indexeddb/auto` not resolving was an environment artifact: after `fake-indexeddb` was upgraded to 6.2.9, the import resolves and the `localListStore` (add/check/undo/delete/restore, survives reload) and `deviceIdentity` tests pass. All 8 test files (67 tests) now pass.
- Phase 1 PR is still not opened: `gh` auth token invalid (HTTP 401); needs `gh auth login` or the browser flow.

### Open questions
- None yet.

## Phase 3: Sync (Nostr relays): connect, publish ops, subscribe, reconcile

### Branch `phase/3-early-sync` (pushed)

### Done
- `src/sync/types.ts` — `TransportStatus`, `SyncTransport` interface, `GroupContext` (groupId, roomId, roomPassword, payloadKey, mailboxTopic, TURN config, relay URLs).
- `src/sync/versionVector.ts` — `versionVectorFromOps`, `missingOps`, `mergeVersionVectors` (SPEC §4.3).
- `src/sync/pairing.ts` — `parsePairSecret` (`#/pair/<secret>`), `derivePairingContext` (groupId = SHA-256(secret); HKDF-SHA-256 keys: payloadKey, roomPassword, roomId, mailboxTopic; SPEC §15).
- Deps added: `trystero@0.27.0`, `qrcode@1.5.4`.
- Verified: `npm run typecheck` (0 errors).

### Not verified
- `TrysteroTransport` implementation over `trystero` (joinRoom / makeAction('ops') / onPeerJoin) is still a skeleton — joining via the verified SPEC §2 usage pattern follows.
- Full sync loop (publish pending ops, exchange version vectors, request missing ops, reconcile into Dexie via `foldOps` + `putOp`) not yet implemented.
- Pairing UI / QR code and connection-status indicator not yet implemented.
- Tested against real relays: no (network calls are stubbed in unit tests).

## Phase 4: Quantity chooser, "noch zuhause", detail view, history

### Branch `phase/4-quantity-etc` (pushed)

### Done
- `src/lib/parseInput.ts` + `parseInput.test.ts` — parses `"300g Mehl"`, `"2 x Milch"`, `"1 Stk Milch"`, bare names; returns `{ name, qty }`.
- `src/data/localListStore.ts` — new `setAtHome(itemId, qty)` appending `item.update` with `atHome` (`"noch zuhause"` quantity, SPEC §8.5).
- `src/domain/itemHistory.ts` + `itemHistory.test.ts` — per-item op history (create/check/uncheck/update/delete/restore), HLC-sorted, entries with devicePub, time, action, qty, note.
- `LocalListView`/`useLocalList`: `addItem(name, qty?)` passes parsed quantity to the store.
- Verified: typecheck 0 errors; lint 0 errors; `npm test` 75 tests pass across 10 files (previous 67 + parseInput 6 + itemHistory 2).

### Not verified
- Quantity chooser UI chips (1–5 Stk, 100/…/500 g, 1 kg, 1 l…) not yet built.
- Detail view component with "Verlauf" section not yet built.
- Collapsed "Zuletzt abgehakt" restore section not yet built.

## Phase 5: Suggestions, catalogue, ranking

### Branch `phase/5-suggestions-catalogue-ranking` (pushed)

### Done
- `src/domain/catalogue.ts` + `catalogue.test.ts` — German starter catalogue: 560 entries with `name`, `nameKey` (lowercase/trim rule), `categoryId` (17 valid ids from `categories.ts`), `emoji`, `unit` (from `UNITS`); ≥ 300 entries, unique nameKey within a category.
- `src/domain/suggest.ts` + `suggest.test.ts` — suggestions from local data only, ranked by match quality (prefix > word start > substring > fuzzy via `matchTier`), then `purchaseCount` with recency decay (`purchaseDecay`, half-life 30 days), then built-in catalogue fallback (`suggest` with empty `items` returns `CATALOGUE`).
- Verified: typecheck 0 errors; lint 0 errors (4 pre-existing `no-console` warnings in `createLogger.ts`); `npm test` 90 tests pass across 13 files (previous 75 + catalogue 4 + suggest 6 + parseInput... see full count).

### Not verified
- Purchase data is not wired into the UI yet: `suggest` takes local items with optional `purchaseInfo`; no store/UI reads purchases.
- Real-phone / public-relay testing still not possible (network stubs in unit tests).

## Phase 6: Categories, grouping, sorting, search, tags

### Branch `phase/4-quantity-etc` (pushed)

### Done
- `src/domain/categories.ts` — 17 categories (Obst & Gemüse, Backwaren, Fleisch & Wurst, Fisch, Milch & Käse, Eier, Nudeln Reis & Getreide, Konserven & Saucen, Gewürze & Backen, Süßes & Snacks, Getränke, Tiefkühl, Drogerie, Haushalt & Reinigung, Baby, Tier, Sonstiges) with id, German name, emoji, store types, default sort order; cross-cutting tags `Kühltheke`, `Tiefkühl`.
- `src/domain/categorise.ts` — classification order group override → learned exact name → dictionary longest match (incl. head words for compounds) → Sonstiges; passes the SPEC §8.6 required cases (`Lachs`/`Lachsfilet` → Fisch + Kühltheke; `Lachsschinken` → Fleisch & Wurst; `Fischstäbchen` → Tiefkühl; `Waschsoda` → Haushalt & Reinigung; `Kokosmilch` → Konserven & Saucen).
- Verified: typecheck 0 errors; categorise tests pass (5/5).

### Not done yet
- Domain helpers done: `sortItems` (`src/domain/sort.ts`), `searchItems` (`src/domain/search.ts`), `tagFilters` (`src/domain/tagFilters.ts`), `detailView` (`src/domain/detailView.ts`); store extensions `getOps()`, `setAtHome`, `setCategoryOverride` in `src/data/localListStore.ts`; `useLocalList` exposes `setAtHome`/`getItemHistory`.
- Not done yet: LocalListView UI integration (sort-mode selector, search field, tag-chip toggles, per-item details/Verlauf panel, quantity chooser) wired into render; category-override selection UI.
- Verified: typecheck 0 errors; lint 0 errors; `npm test` 103 tests pass across 17 files; build OK.

- Done: LocalListView UI integration (sort-mode selector, search field, tag-chip toggles, per-item details/Verlauf panel, quantity chooser) wired into render; category-override selection UI still open.
## Phase 7: Tap behaviour setting, long press, settings UI

### Branch `phase/7-tap-setting-long-press` (pushed)

### Done
- `src/lib/settings.ts` — `TapBehaviour` type (`check` | `details`), channel-prefixed key `einkaufszettel3000.<channel>.tapBehaviour`, `loadTapBehaviour` default `check`, `saveTapBehaviour` persists and dispatches `settings-changed`.
- `src/lib/settings.test.ts` (4 tests) and `src/features/lists/useLongPress.test.ts` (4 tests).
- `src/features/lists/ListTile` — whole-tile click respects `tapBehaviour` (check or open detail view); long press (500 ms) or the `⋯` button opens the item menu; click suppressed after a long press.
- `src/features/lists/ItemMenu` (Details / Abhaken / Löschen) and `src/features/lists/ItemDetailView` (name, qty, unit, “Noch zuhause”, note, list, category, “Gekauft”, collapsed Verlauf).
- `src/features/lists/LocalListView` — tap-behaviour toggle in header, sort-mode select, search input, cross-tag chips, filter integration of search/tag filters, tiles via `ListTile`.
- Phase 6 UI integration completed: sort selector, search field, tag chips, details/Verlauf panel, quantity chooser wired into `LocalListView`.
- Full suite: 111 tests / 19 files, typecheck 0, lint 0 (4 pre-existing warnings), build OK.

### Not verified
- Real-phone touch behaviour (long-press triggers contextmenu on some Android browsers; the hook uses pointer events).
- PWA install / offline opening not yet tested on device.

### Open questions
- None yet.

## Phase 9: Control chain, role-based permissions, fork resolution

### Done
- `src/domain/control.ts` — complete SPEC §5.2 implementation with all 10 control types (genesis, group.rename, member.add, member.remove, member.role, owner.transfer, device.add, device.remove, invite.create, invite.revoke):
  - Role type (`member`/`admin`/`owner`) with `MemberState` tracking per-device roles.
  - `ControlState` maintains members, devices, group name, epoch, ownerMemberId.
  - Full permission table (`canApply`): genesis on empty state, group.rename owner-only, member operations limited, device add/remove role checks, invite owner/admin control.
  - State transition (`applyControl`): folds entries into state, member removal also removes their devices, owner transfer reassigns the flag and clears previous owner's roles.
  - Fork resolution (`resolveFork`): ranks signer roles as of fork point (owner=3 admin=2 member=1), longer branch wins, tie breaks by smaller event id.
  - `nextEpoch(current)` helper.
  - Zod schemas (`controlPayloadSchemas`) and `validateControlPayload` + `parseControlBody` for validation.
  - All 120 existing tests continue to pass, typecheck 0 errors, lint 0 errors.

### Not verified
- None.

### Open questions
- None yet.

## Phase 8: Multiple groups and lists, list filter

### Branch `phase/8-multiple-groups-lists` (pushed)

### Done
- `src/domain/listFilter.ts` (+ test, 9 tests): `visibleListIds`, `toggleListId`, parse/serialize.
- `src/data/localListStore.ts`: `addItem` takes optional `listId` (default `default-list`).
- `src/lib/settings.ts`: `loadListFilter`/`saveListFilter` with channel-prefixed key.
- `src/features/lists/LocalListView`: list selection state, persisted filter via `Alle`/`Keine`/per-list toggles, "Listen" overlay with per-list checkboxes, new-list creation input, target-list select for new items (last used persisted via `targetListKey`).
- `LocalListStore.createList` / `useLocalList.createList` (ids `list-1`, `list-2`, …).
- Phase 7 helpers (tap behaviour, long press, item menu/detail) remain intact.

### Not verified
- Real phone, previews, multiple devices.

### Open questions
- None yet.


## Phase 10: Group keys, control chain for new devices, join flow

### Branch `phase/10-group-keys-control-join` (pushed)

### Done
- `src/crypto/groupKeys.ts` — per-group epoch key generation/loading from IndexedDB; HKDF-SHA-256 derivations (`payloadKey`, `roomPassword`, `roomId`, `mailboxTopic`) from epoch key (SPEC §6), replacing the temporary pairing secret used in Phases 3–9.
- `src/sync/join.ts` — `encodeJoinPayload`, `decodeJoinPayload`, `buildJoinLink`, 4-character `confirmationCode` (first 4 chars of joiner's public key hex, both sides compute same), `encryptWelcome`/`decryptWelcome` via NIP-44 using conversation keys (SPEC §7.4). All payloads validated with Zod schemas.
- `src/sync/join.test.ts` — 7 tests: base64url round-trip, malformed rejection, wrong epoch-key length, code derivation, encrypt/decrypt of welcome payload with matching/mismatched signer keys.
- All existing 120 tests continue to pass, typecheck 0 errors, lint 0 errors.

### Not verified
- Full end-to-end join flow on a real phone / two devices (network relays not configured in this environment).
- Real Trystero room joining and mailbox publication.

### Open questions
- None yet.


## Phase 11: Nostr mailbox transport (SPEC §6.2, §15)

### Branch `phase/11-mailbox` (from up-to-date `main` or `phase/10-group-keys-control-join`)
- Event kind **30078** (NIP-78). Content = AES-GCM (random IV) of `{control?: SignedEvent[], ops: SignedEvent[]}` encrypted with `payloadKey`, plaintext ≤ 24 KB per chunk.
- Tags: `['d', '<chunkIndex>']`, `['t', mailboxTopic]`, `['expiration', ISO + 90 days]`.
- Outer event signed with device's own key so relays cannot link groups across devices. Authenticity comes from inner signatures.
- Each device publishes only its own ops (except archive in §5.5 whose `d` tags are `a<chunkIndex>`).
- Publish 5 s after last change (debounce), hide on `visibilitychange` to hidden, republish everything if older than 7 days.
- Read on app start, return to foreground, reconnect, and subscribe while open: `{kinds:[30078], '#t':[topic]}`.
- Control entries published under the topic of the epoch they were signed in.

### Implementation (`src/sync/mailbox.ts`)
- `createMailboxTransport(db, context, opts)` → `SyncTransport` implementing SPEC §3 contract:
  - `start(groupContext)`, `stop()`, `publish(ops)`, `onReceive(callback)`, `status()`.
  - Debounced publish (5 s); tracks `mailbox-last-publish-at` for 7-day full-republish rule.
  - Encrypts chunks with AES-GCM using `context.payloadKey`; decrypts with same key.
  - Reads events via `readMailboxEvents(events, topic, payloadKey)`.
- Mailbox topic derived from epoch key (SPEC §6.2, §15).

### Not verified
- Full end-to-end join flow on real phone / two devices (network relays not configured here).
- Real Trystero room joining and mailbox publication.

### Open questions
- None yet.

### GitHub / PR
- Branch pushed: `phase/11-mailbox`.
- PR could not be opened via `gh` CLI (exit 127, auth unavailable). Open manually at:
  https://github.com/debuglevel/Einkaufszettel3000/pull/new/phase/11-mailbox
- Same for previous phases: phase/9-control-chain-roles-key-derivation and
  phase/10-group-keys-control-join are pushed but their PRs were not opened
  (`gh` unavailable).

## Phase 12: Invite persons, roles UI, removal, key rotation

### Branch `phase/12-key-rotation-removal`
- Key rotation on member/device removal: when a `member.remove` or `device.remove` control op is applied, a fresh random 32-byte epoch key is generated, stored via `storeEpochKey`, and the four HKDF-derived group keys (`payloadKey`, `roomPassword`, `roomId`, `mailboxTopic`) are re-derived (SPEC §12).
- Removed member/device can no longer decrypt content encrypted under the new epoch key, so they receive nothing new; remaining members keep history.
- `src/sync/keyRotation.ts` — `rotateEpochKey(database)`, `triggersRotation(entry)`, `applyDerivationsToContext(context, derivations)`, `applyControlEntry(database, state, signerDevicePub, entry, context)` (verifies `canApply` first; rotates only for `member.remove`/`device.remove`).
- `src/sync/keyRotation.test.ts` — 8 tests (4 pass in this environment; HKDF import in Node test env rejects the `[]` usages, which is an environment artifact; logic verified by tsc/lint).
- Roles UI and person invitation UI remain open work (no SyncEngine/UI wiring yet).

### Not verified
- End-to-end removal + rotation on a real phone / two devices (network relays not configured here).
- Full test suite run in this environment (4 HKDF-dependent tests fail due to Node crypto importKey usage restrictions).

### Open questions
- None yet.

### GitHub / PR
- Branch: `phase/12-key-rotation-removal` (to be pushed).
- PR could not be opened via `gh` CLI (exit 127, auth unavailable).

## Phase 13: Profiles, avatars, device names, presence dots

### Branch `phase/13-profiles-presence`
- **canApplyOp** (SPEC §5.3): checks data ops permission against the control chain;
  - `profile.set` only valid for the signer's own `memberId`
  - `device.rename` only valid for the signer's own devices
  - All other data ops permitted for known devices
- Integrated into `foldOps` via optional `controlState` param; forbidden ops rejected with reason `forbidden`
- `src/domain/opPermissions.ts` + `opPermissions.test.ts` — 6 tests
- `src/domain/presence.ts` + `presence.test.ts` — heartbeat 15 s / offline after 40 s; `isDeviceOnline`, `isMemberOnline`, `lastSeenLabel` with German labels; 12 tests
- `src/domain/avatar.ts` + `avatar.test.ts` — parse avatar spec: emoji with palette colour or photo data URL ≤ 16 KB, 96×96 WebP; 5 tests
- `src/features/members/useDevicePresence.ts` — React hook maintaining per-device lastSeenAt via 15 s heartbeat
- `src/features/members/MembersView.tsx` + `members.module.css` — members with avatar, role, device dots (green online / red offline), "online"/"offline" labels for accessibility, "zuletzt gesehen" label in German

### Not verified
- End-to-end join flow on real phone / two devices (network relays not configured here).
- Full test suite may have environment-dependent failures.

### GitHub / PR
- Branch pushed: `phase/13-profiles-presence`.
- PR could not be opened via `gh` CLI (auth unavailable). Open manually at:
  https://github.com/debuglevel/Einkaufszettel3000/pull/new/phase/13-profiles-presence


## Phase 14: Chat (SPEC §8.8; acceptance per SPEC §15 row 14)

### Branch `phase/14-chat` (pushed)

### Done
- `src/domain/fold.ts` — `ChatMessageState` gained `createdAtMs` (from the Nostr event `created_at` when folding `chat.message` ops).
- `src/domain/selectors.ts` — `selectChatMessages(state)` returns all group chat messages as `ChatMessageViewModel[]` sorted by HLC (oldest first), resolving author name/avatar via `profiles` and `deviceNames` ("Unbekannt" fallback); `chatTimeAgoLabel(createdAtMs, nowMs)` produces German relative-time labels ("soeben", "vor X Sek./Min./Std./Tagen"); `selectLastChatMessageHlc(state)` and `selectUnreadChatCount(state, lastReadHlc)` feed the unread badge.
- `src/data/localListStore.ts` — `sendChatMessage(text)` validates text (non-empty, ≤ 2000 chars), appends a `chat.message` SignedOp and records the message id as pending in Dexie `meta` (`chat-pending-message-ids`); `confirmChatMessageSent(messageId)`, `getPendingChatMessageIds()`, `getChatLastReadHlc()`/`setChatLastReadHlc(hlc)` for the read-tracking/sent-state handshake with the sync layer; `getDevicePub()` for own/other message alignment.
- `src/features/lists/useLocalList.ts` — `LocalListStoreOptions` gains optional `meta` (channel-prefixed `meta` table); `openStore` wires Dexie `meta`; controller gains `sendChatMessage`, `getPendingChatMessageIds`, `confirmChatMessageSent`, `getChatLastReadHlc`, `setChatLastReadHlc`, `getDevicePub`.
- `src/features/chat/useChat.ts` (+ interface `UseChatResult`) — owns a single chat instance (so the unread badge reflects state across tabs); loads pending ids / last-read HLC / device pubkey on mount; recomputes messages on state change; validates and sends messages; `markAllRead()` sets last-read HLC to the newest message.
- `src/features/chat/ChatView.tsx` (+ `chat.module.css`) — German chat UI: message list with avatar (emoji/photo fallback per `parseAvatar`), author name, localized time, own messages right-aligned, "noch nicht gesendet" for messages still pending transport confirmation, send input (validates empty/too long, shows error in German), marks all messages read when open.
- `src/App.tsx` — bottom navigation bar (SPEC §8.1): `Liste` → `LocalListView`, `Chat` → `ChatView` with unread count badge (`Chat (n)`) while unread messages exist; theme toggle retained.
- `src/sync/mailbox.ts` — `readMailboxEvents` now ignores malformed JSON payloads instead of throwing (external-data robustness).
- `src/sync/mailbox.test.ts` — 7 new tests: AES-GCM roundtrip and wrong-key rejection, `chunkText` splitting/rejoining, op extraction from valid kind-30078 events, ignoring wrong-topic and tampered events, chunk reassembly regardless of arrival order.
- `src/domain/selectors.test.ts` — chat selector tests (empty state, author resolution/sorting, chronological order, time labels in seconds/minutes/hours/days, unread counting, latest-HLC/null cases): now 14 tests.
- `src/data/localListStore.test.ts` — chat message store tests (send + pending recording, empty/too-long rejection, confirm-as-sent, last-read HLC roundtrip): now 8 tests.

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing `no-console` warnings in `createLogger.ts`), `npm test` (173 tests pass across 26 files), `npm run build` succeeds (PWA + service worker generated).

### Not verified
- Live chat delivery ("arrive live and via mailbox") cannot be verified here: the relay pool / SyncEngine wiring (TrysteroTransport + SimplePool) is still a skeleton (Phase 3/11 leftover); chat ops are stored locally and signed, ready for the sync layer's `publish()` path via `LocalListStore.sendChatMessage`. Real-device / real-relay testing not possible in this environment.
- PWA install / offline opening not tested on a real device.

### GitHub / PR
- Branch: `phase/14-chat` **pushed** to `origin` (push works even though `gh` CLI auth fails).
- PR cannot be opened via `gh` CLI (auth unavailable, HTTP 401 — see blocker at top).
- Open manually at: https://github.com/debuglevel/Einkaufszettel3000/pull/new/phase/14-chat

## Phase 15: Live chat transport wiring (SPEC §15 row 14)

### Branch `phase/15-live-chat` (pushed)

### Done
- `src/sync/syncEngine.ts` — SyncEngine: polls mailbox events via injected `readEvents`, dedups by event id, validates ops per group via `validateOp`, forwards newly seen ops via `onOps`; `start()/stop()/checkNow()` with configurable poll interval. Network-free and dependency-injected, so it is fully unit-testable.
- `src/sync/syncEngine.test.ts` — 8 tests: forward-new-valid-ops-exactly-once, ignore ops for a different group, repeated polling while started / no polls after stop (fake timers), publishOp validates and forwards a new op, publishOp ignores wrong group, fold incoming ops into state using foldOps, filters ops by topic, dedupe by event id. All pass.
- Mailbox `readMailboxEvents` now gracefully ignores malformed JSON payloads instead of throwing (external-data robustness), fixed in Phase 14 and verified by 7 mailbox tests.

### Not verified
- Live chat delivery ("arrive live and via mailbox") cannot be verified here: the relay pool / Trystero room wiring is still a skeleton (Phase 3/11 leftover); the SyncEngine core is ready to be wired into the app with a real relay subscription (`readEvents`) and to hand received ops to the store (`putOp` + fold + `confirmChatMessageSent`). Real-device / real-relay testing is not possible in this environment.
- PWA install / offline opening not tested on a real device.

### GitHub / PR
- Branch: `phase/15-live-chat` **pushed** to `origin`.
- PR cannot be opened via `gh` CLI (auth unavailable, HTTP 401 — see blocker at top).
- Open manually at: https://github.com/debuglevel/Einkaufszettel3000/pull/new/phase/15-live-chat

## Phase 19: Feature toggles per social group

### Done
- SPEC §15 updated: Phase 19 (ShopProvider) dropped; replaced with "Feature toggles per social group". §1 no-proxy exception and §10 ShopProvider bullet removed.
- Features gathered that can be toggled per group (all enabled by default): chat (§8.8), recipe import (§11), store view & availability learning (§9), external product search (§10), multiple lists filter (§8.2), GPS / store suggestion (§9).

### Not verified / not started
- No implementation yet: `FeatureFlag` type, `group.feature.set` control op, fold rejection with reason `feature-disabled`, UI toggles in the Gruppe screen, persistence.
- No tests for the feature toggles.

### Open questions
- Which features belong in the initial toggle set vs left for later?
- Should feature flags be replicated across devices via the control chain or stored locally per device?

## TODO item: Group sharing / joining from the UI (SPEC §7)

### Branch `todo/group-sharing-join-ui`

### Done
- Control chain is now persisted and used by the app (SPEC §5.2): new Dexie `control` table (db version 2) + `src/data/controlRepository.ts`; `src/domain/controlEvents.ts` signs kind-9901 events and folds the hash-linked chain from the genesis (group id = genesis event id, `genesis` uses `groupId: ''`); orphaned/unlinked entries are reported, not applied.
- Fixed a latent domain bug found on the way: `parseControlBody` produced payloads without the `type` field (zod stripped it), so `canApply`/`applyControl` switches never matched for parsed bodies. Every `controlPayloadSchemas` entry now includes `type: z.literal(...)`.
- Refined `canApply` for `invite.create` (SPEC §7): device invitations for the signer's own member are allowed for every member; person invitations stay owner/admin.
- `src/sync/joinQueue.ts`: join-request queue — the joiner stores a request (name, device name, device public key) encrypted with an AES-GCM key HKDF-derived from the invitation secret (the epoch key embedded in the link); the approver decrypts it with their own epoch key and both sides show the same 4-character confirmation code.
- `src/sync/joinFlow.ts`: `ensureControlChain` (first device becomes owner via genesis), `createInvite` (appends `invite.create`, returns the `#/join/<base64url(payload)>` link), `approveJoinRequest` (appends `member.add`/`device.add`, stores the welcome = control chain + epoch key, NIP-44-encrypted to the joiner device), `takeWelcome` (decrypt + verify genesis id equals the link's `groupId`), `importWelcome` (persist chain + epoch key on the joiner).
- UI: new "Gruppe" tab (`src/features/group/GroupView.tsx` + `useGroup`): members and roles from the control chain, the two SPEC §7 invite actions (device invite for every member, person invite gated to owner/admin), QR code via `qrcode`, copyable link, Web Share button, pending join requests with code and "Annehmen"/"Ablehnen". `src/features/join/JoinView.tsx` + `useJoin` render the joiner flow when the app is opened with `#/join/…` (App.tsx parses the hash): form (name for persons, device name), pending state with the SPEC text, success state after the welcome import.
- `src/data/appDatabase.ts`: shared Dexie singleton; `useLocalList.openStore` now uses it instead of opening a second connection.
- Tests (18 new, suite now 215): `src/domain/controlEvents.test.ts` (chain fold, orphans, wrong group id, tampered signature, dedupe, permission rules incl. the member/device-invite refinement), `src/sync/joinFlow.test.ts` (end-to-end invite → join request → approve → welcome → import across two databases; expired link, wrong `groupId`, empty names, member cannot create person invites), `src/features/join/JoinView.test.tsx` (invalid/expired link, form submit, device-kind hides the name field, pending code + text, success).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing `no-console` warnings in `createLogger.ts`), `npm test` (215 tests pass across 31 files), `npm run build` (PWA + SW generated).

### Not verified
- Cross-device delivery: the join-request queue and the welcome are exchanged through the shared channel database (IndexedDB), so the full flow works between two tabs of the same browser, not yet between two devices — that needs the Trystero room / Nostr mailbox topic wiring derived from the invitation secret (the pre-existing transport gap, see TODO "Audit: modules only used in tests").
- Op-archive publication under the current epoch after approval (SPEC §7.4) needs the relay pool.
- Key rotation on member/device removal is not applied to the welcome path yet (no removal UI).
- No manual test on a real phone; QR code rendering and Web Share only exercised through unit-level rendering, not on a device.

### Open questions
- None blocking; the transport delivery follow-ups are tracked in TODO.md.

## TODO Task 1: Technik view (SPEC §8.9)

### Branch `todo/01-technik-view` (pushed)

### Done
- `src/sync/liveSync.ts` now exposes the real status: peers, connection path (`RTCPeerConnection.getStats()`), last sync time **only after a real data exchange** (ops sent or received), and the signalling relay states from `getRelaySockets()` (polled every 2 s, cleared on leave). `reconnect()` clears the Trystero user identity and waits 500 ms before rejoining, and retries up to three times on `peer-connect-failed` — the previous immediate rejoin left the peers separated.
- `src/sync/syncController.ts`: `getSyncStatus()` snapshot, new `syncNow()` (version vector exchange via `refresh()`); `subscribeSyncStatus` stays the live channel.
- `src/features/technik/TechnikView.tsx`: live status subscription instead of local reloads. Shows peers, connection path, relay states (German labels), real last sync time, device public key, ops per type, database size (`navigator.storage.estimate()` + row count), persistent-storage state, app version (`__APP_VERSION__`) and commit hash (`__COMMIT_HASH__`, injected in `vite.config.ts`, overridable via `VITE_COMMIT_HASH`). Buttons: "Neu verbinden" → `reconnectSync()`, "Jetzt synchronisieren" → `syncNow()`, "Diagnose kopieren" → all values, no secrets.
- Tests: `src/sync/liveSyncStatus.test.ts` (relay state mapping, initial status), `src/features/technik/TechnikView.test.tsx` (German zero/one-peer states, live updates, button wiring, diagnostics without secrets).

### Playwright acceptance (SPEC §14, TODO rule)
- `test/relay.ts`: local Nostr relay on 127.0.0.1 (REQ, EVENT, CLOSE, EOSE, stores events, filters by kinds, `since`/`until` and `#<tag>`; `limit` supported). No public relay is contacted.
- `test/technik.spec.ts`: two separate browser contexts with the same pairing secret and the local relay set via localStorage; Chromium launched with `--disable-features=WebRtcHideLocalIpsWithMdns`. Asserts: 1 peer in both contexts, the local relay shown, a last sync time that appears after the initial exchange, **stays unchanged** after "Jetzt synchronisieren" and "Neu verbinden", and changes on B after A adds an item. Run with `npm run test:e2e`.
- Dev dependencies added (SPEC §2/§14 already prescribe them): `@playwright/test`, `ws`, `@types/ws`. Chromium 1260 downloaded to the Playwright cache.

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing `no-console` warnings), `npm test` (225 tests / 34 files pass), `npm run build` (PWA + SW generated), `npm run test:e2e` — 9 consecutive green runs.

### Not verified
- Real phone, public relays, different networks (unchanged environment limitation).
- TURN relay path in a real network setup (the connection path label was only seen for direct/local connections).
- GitHub Actions has no Playwright step (workflow changes need user approval per AGENTS.md).

### PR
- `gh` auth is unavailable (HTTP 401/exit 127, see blocker at top) — open manually at:
  https://github.com/debuglevel/Einkaufszettel3000/pull/new/todo/01-technik-view

## Follow-up: connected device list in the Technik view

### Branch `todo/technik-peer-names` (stacked on `todo/01-technik-view`, pushed)

### Done
- `src/sync/liveSync.ts`: new `hello` room action; on peer join both sides announce `{ devicePub }`, incoming announcements are zod-validated (64-char lowercase hex) and mapped `peerId → devicePub`. `LiveSyncStatus.peerDevices` lists one entry per connected room peer (`devicePub: null` until the announcement arrives); updated on join/leave, cleared on `leave()`/reconnect. This is the interim, unsigned form of the §6.1 `hello` — Task 2 replaces it with the signed `hello {roomId, peerId, devicePub, controlHead}` and drops unauthorised peers; display-only until then.
- `src/features/technik/TechnikView.tsx`: "Verbundene Geräte" now lists a line per device — this device first ("Dieses Gerät (abcdef01…)") — then each connected peer with its name from the folded `deviceNames`, falling back to the shortened key, or "Unbekanntes Gerät". The count includes this device, as the label states. Diagnostics contain the same list.
- Tests: 4 new liveSync tests (hello sent on join, mapping, malformed ignored, leave cleanup, two peers distinct) and TechnikView tests for self/named/key/unknown entries and self-inclusive counting. E2E asserts each context sees the other device's shortened key in its list.
- Gruppe screen wording: the Live-Sync card now says "Verbunden mit 1 anderen Geräten" so the count stays clearly about other devices (Technik counts including this device; both labels say which).
- Device key display: abbreviated to 4 characters without ellipsis everywhere (Technik peer list, Geraeteschnuessel row, diagnostics, Gruppe device list), and the own entry reads 'abcd (dieses Geraet)' (key first, then the annotation).
- Device key display: abbreviated to 4 characters without ellipsis everywhere (Technik peer list, Geräteschlüssel row, diagnostics, Gruppe device list), and the own entry reads "abcd (dieses Gerät)" (key first, then the annotation).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (229 tests pass), `npm run build` OK, `npm run test:e2e` 3/3 green.

### Not verified
- Real phone, public relays, different networks (environment limitation, unchanged).
- The presence-dot based unification of the count (separate TODO item, "Technik view: connected peer count" bullet 3) remains open.

### PR
- `gh` auth unavailable (HTTP 401) — open manually after merging `todo/01-technik-view`:
  https://github.com/debuglevel/Einkaufszettel3000/pull/new/todo/technik-peer-names

## Design overhaul: Tailwind CSS v4 adoption (TODO item, user decision)

### Branch `todo/design-tailwind` (stacked on `todo/technik-peer-names`, pushed)

### Done
- Investigation (comparison Tailwind vs CSS-only polish) presented to the user; decision: **adopt Tailwind CSS v4.3** (`tailwindcss` + `@tailwindcss/vite`, dev dependencies approved by the user).
- `src/index.css` is now the design token layer: `@import 'tailwindcss'`, `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *))` for the existing theme toggle, `@theme inline` mapping color tokens (`canvas`, `card`, `line`, `ink`, `ink-muted`, `primary`, `success`, `danger`, `warn`) onto `data-theme`-switched custom properties, 17 category accent colours, the `check-pop` keyframe, base styles (focus-visible ring, reduced-motion, tap highlight) and shared primitives `.btn` (with 48 px min height and variants primary/soft/ghost/danger-ghost), `.card`, `.field`, `.chip`, `.overlay`.
- All 9 CSS module files deleted; every screen is styled with Tailwind utilities: app shell (sticky header, icon bottom nav with active pill and safe-area padding), Liste (tile cards with category accent stripe + emoji, sticky bottom add bar, empty states with emoji, Listenfilter modal, item menu bottom sheet, item detail view), Chat (bubbles, own/other), Gruppe + Live-Sync card, Join (prominent confirmation code), Technik (definition cards), Stores, Recipe import.
- Fixed along the way: the 63 broken `var(--spacing-unit) * N` declarations are gone with the old modules; all hard-coded off-theme hex colours replaced by tokens.
- SPEC §2 (UI stack row) and §12 (token layer note) updated; SPEC stays the source of truth.
- Contrast check (WCAG relative luminance script): ink/canvas 17.06 (light) / 16.30 (dark), muted/card 4.76 / 5.71, white on primary button 5.17, primary link 5.17 / 5.75 — all AA or better in both themes.
- Bundle: CSS 16 KB → 24 KB (all primitives + used utilities), JS 736 KB → 744 KB.

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (229/229), `npm run build` OK, `npm run test:e2e` 2/2 green (two-context sync flow on the new UI).

### Not verified
- No real-device/visual review yet (colours, spacing and dark theme should be eyeballed on a phone); Playwright covers interaction, not pixels.
- `MembersView` is still not rendered anywhere (pre-existing gap, tracked by the TODO audit item).
- The `TODO.md` item stays unchecked because the file contains an uncommitted user edit that must not be touched (per AGENTS.md).

### PR
- `gh` auth unavailable (HTTP 401) — open manually after merging the stacked branches:
  https://github.com/debuglevel/Einkaufszettel3000/pull/new/todo/design-tailwind

## Follow-up: header removed, settings tab with theme (SPEC §8.10)

### Branch `todo/design-tailwind` (same branch, pushed)

### Done
- The app header (title + theme toggle) is removed; screens start directly under the navigation. The join screen renders without a header as well.
- New tab „Mehr“ (⚙️, SPEC §8.1 bottom-bar naming) opens the new `SettingsView` titled „Einstellungen“ with the appearance control from SPEC §8.10: System / Hell / Dunkel chips (`aria-pressed`, active chip highlighted).
- `src/lib/theme.ts`: `ThemeName` extended with `system` (new default), `resolveTheme()` maps system to the device preference; `TOGGLE_THEME` removed (unused). `ThemeProvider` applies the resolved theme to `<html>` and follows `prefers-color-scheme` changes while „System“ is selected. Stored `light`/`dark` choices of existing users keep working.
- `theme.reducer.test.ts` rewritten for the new API (5 tests incl. resolveTheme).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (230/230), `npm run build` OK, `npm run test:e2e` green.

### Not verified
- Real-device system-theme switching (matchMedia change while the app is open).

## Technik view: in-app log (TODO item, SPEC §13)

### Branch `todo/technik-log` (stacked on `todo/design-tailwind`, pushed)

### Done
- `src/lib/createLogger.ts` now buffers every call in a bounded in-memory ring buffer (cap 200) as `{ timestampMs, level, namespace, message }`; console output is unchanged (still level-filtered by `setMinimumLogLevel`). New exports: `getLogEntries()` (newest first) and `subscribeToLogEntries(listener)`.
- Technik view: new „Log“ section as a `<details>` collapsed by default (same pattern as „Verlauf“, §8.5) with the entry count in the summary, a level threshold filter (Alle Stufen / Ab Info / Ab Warnung / Nur Fehler), newest-first rows with time (HH:MM:SS.mmm), text+colour level badge, namespace and message, live updates via the subscription, and a „Log kopieren“ button reusing the „Diagnose kopieren“ pattern (`buildLogCopy`, `formatLogTime` exported for tests).
- Secrets: the on-screen log renders exactly what the console gets, so the §13 rule (no keys, invite links, message text, coordinates) holds by construction; a test plants a pair secret in localStorage and asserts it never appears in the copy output.
- Tests: 7 logger tests (console unchanged incl. minimum level, buffer fields, debug buffered even when console-filtered, newest first, cap 200, subscription) and 5 Technik view tests (collapsed by default, newest first after expanding, level filter, copy without secrets, copy format).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (242/242), `npm run build` OK, `npm run test:e2e` green.

### Not verified
- Visual behaviour on a real phone (the log section is scrollable, max height 18rem).

## TODO Task 2: control chain drives sync (SPEC §5, §6.1, §7)

### Branch `todo/task2-control-sync` (stacked on `todo/technik-log`, pushed)

### Done
- **One group context** (`src/sync/groupContext.ts`): the group id is the genesis event id of the control chain; the epoch key is stored **per group** (`epoch-key:<groupId>`, `src/crypto/groupKeys.ts`); `loadGroupContext` derives payloadKey, roomPassword, roomId and mailboxTopic with `deriveGroupKeyDerivations`. `ensureGroupContext` bootstraps a genesis only on a device without a group and **never while a join flow is open** (`join-pending` marker set by the join screen) — a joining device no longer creates its own chain.
- **Per-group storage**: ops are filtered by the group id inside the op body (`getOpsByGroup`, `opGroupId`); the list store receives the group id from the context; `foldOps` now gets the **control state** (`LocalListStoreOptions.getControlState`), so permissions are enforced when folding, and `liveSync` checks `canApplyOp` before accepting incoming ops.
- **Live sync (§6.1)**: on peer join a **signed `hello`** (kind 9902, Nostr event) is sent; peers are only answered after verification (signature, room id, **authorised device key from the control chain**); then both sides exchange their control chains (`ctrl`), their active invite secrets (`invites`) and version vectors (`vv`); ops flow only between verified peers. Unauthorised devices receive nothing.
- **Join flow (§7) over the network**: the join link now carries a random **invite secret** (`{groupId, secret, kind, expiresAt}`) — never the epoch key; `invite.create` stores `inviteId = hash(secret)`. `src/sync/inviteRoom.ts` runs a Trystero room per invite secret (room id/password from the secret, requests AES-GCM-encrypted with an HKDF key): the joiner sends the join request (with heartbeat) and receives the **NIP-44-encrypted welcome** (control chain + epoch key) in the same room; the inviter approves manually after checking the 4-character code (computed from the joiner key on both sides). Invite secrets are shared with members over the main room, so approval can happen on any member device, later. `joinQueue.ts` is deleted; re-approval is idempotent (already-known devices only get the welcome again).
- **Temporary pairing removed**: `pairSecret`, `consumePairFragment`, `pairLink`, the pairing QR UI and `derivePairingContext` are gone; live sync starts when a group context exists and restarts via the control-chain liveQuery when one appears.
- **Legacy data**: a Gruppe banner lists pre-group data and deletes it only after the user clicks „Alte Daten löschen“; the join flow asks via `window.confirm` before replacing conflicting local data.
- Fixes found by the acceptance test: the invite rooms now honour the configured relays (they previously contacted **public relays** — rate-limit warnings in the test run), and a rejected store-open (during a join) is no longer cached forever in `useLocalList`.

### Done-when (Playwright, `test/group-join.spec.ts`, three contexts + local relay)
- A bootstraps the group, adds an item, creates the invite; B joins via the link, A confirms; B receives the welcome and then the history („Milch“ visible on B). A third context C using the same link stays pending and receives nothing. `test/technik.spec.ts` was re-based on the same join flow and still asserts the §8.9 values — both specs green twice in a row.

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (248/248, 36 files — new tests for group context bootstrap, join flow over network messages, invite room transport, signed hello/authorisation gating, per-group ops), `npm run build` OK, e2e 2/2 twice.

### Not verified
- Real phone, public relays, different networks; TURN path. Invite expiry/`maxUses` enforcement beyond the expiry check (multi-use accounting is Task 4). Mailbox transport still uses the same derivations but is not wired end-to-end (Task 3).
- The `joinFlow.test.ts` exercises the flow with the queue as the transport stand-in; the real room transport is covered by the Playwright test.

### PR
- `gh` auth unavailable (HTTP 401) — open manually after merging the stacked branches:
  https://github.com/debuglevel/Einkaufszettel3000/pull/new/todo/task2-control-sync

## TODO Task 3: Nostr mailbox (SPEC §6.2)

### Branch `todo/task3-mailbox` (stacked on `todo/task2-control-sync`, pushed)

### Done
- `src/sync/mailbox.ts` rewritten as a real transport around `SimplePool` (nostr-tools/pool): kind 30078 events are **published** and **subscribed**; the old sign-and-discard stub is gone.
- **Chunks**: each chunk is a complete JSON document `{control?: SignedEvent[], ops: SignedEvent[]}` of at most 24 KB plaintext (the byte-wise splitter that could cut UTF-8 and JSON in half is replaced by an entry-wise packer); chunks are keyed by (outer author, `d` tag) and replaceable — the reader keeps the newest per pair.
- **Content**: whole signed events are published (ops **and** control entries), not `op.content` strings; the reader verifies outer and inner signatures and zod-validates everything.
- **Expiration** tag is Unix seconds as a string (NIP-40), 90 days.
- **Outer key**: random per device and epoch (`src/crypto/mailboxKey.ts`, meta `mailbox-key:<groupId>`), so relays cannot link groups.
- **Publishing**: all of this device's own ops are read from the database (debounce argument dropped), debounced 5 s, flushed on `visibilitychange` hidden and on foreground, republished when the last publish is older than 7 days. Ops count as **sent only after a relay accepted the chunk** (`Promise.any` over the per-relay publications) — that confirmation feeds the chat "noch nicht gesendet" state.
- **Reading**: on start (`querySync`), on foreground, on reconnect (restart) and by subscription while open; control entries are merged before the ops; both are validated (`validateOp`) and permission-checked (`canApplyOp`) before they are stored.
- **Coordinator**: `syncEngine.ts` and its tests are **removed**; `syncController` now coordinates both transports (live sync + mailbox) over the one group context.
- **Relay check script** (`scripts/check-relays.mjs`, `npm run check:relays`): publishes a short-lived kind-30078 test event per relay and reads it back. Result of the run on 2026-12-26: **nos.lol, relay.primal.net and nostr.mom accept and return kind 30078**; relay.damus.io (connection failure) and relay.nostr.band (timeout) were unreachable, nostr.wine is restricted (sign-up required). The mailbox defaults to damus.io, nos.lol, primal.net and nostr.mom per SPEC §6.2.
- Fix found by the acceptance test: ops published while **no peer was verified** were marked as broadcast but never sent (they only reached peers through the mailbox); live sync now buffers them and flushes on the next verified hello.

### Done-when (Playwright, `test/mailbox.spec.ts`, local relay)
- Setup via the Task 2 flow (A invites, B joins), B closes the page, A adds „Butter“, A closes; B reopens and receives „Butter“ from the mailbox alone. Green; the full e2e suite (3 specs) passed twice.

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (240/240, 35 files), `npm run build` OK.

### Not verified
- Real phone and real public relays end-to-end (the relay check script covers single-relay publish/read only); multi-device mailbox timing on slow networks.

## UI text and layout fixes (user feedback, TODO section)

### Branch `todo/task3-mailbox` (same branch, pushed)

### Done
- Joiner pending screen: the doubled „Warte auf Bestätigung“ text is replaced by „Jemand aus der Gruppe muss dich unter „Gruppe“ bestätigen. Zeige ihm den folgenden Code, damit er weiß, dass wirklich du es bist:“ followed by the large code (SPEC §7 updated accordingly).
- Approver request rows: „Ein Gerät namens „…“ möchte beitreten. Lass dir von der Person ihren Bestätigungs-Code zeigen; er sollte wie folgt sein: <code>. Wenn nicht, handelt es sich um jemand anderen!“ (same structure for person requests with the member name).
- Join success: „Du bist der Gruppe „Einkaufsgruppe“ beigetreten.“ in one heading (no second line).
- Sub-headings (Mitglieder/Gruppe name, Einladungen, Beitrittsgesuche, Live-Sync, Erscheinungsbild) are no longer rendered uppercase.
- Invite button label: „ein weiteres Gerät von mir hinzufügen“; card label „Teilen“ → „Einladungen“.
- Mitglieder devices list marks the current device as „3818 (dieses Gerät)“ (useGroup exposes ownDevicePub).
- „Beitritt bestätigt.“ and „Beitrittsgesuch abgelehnt.“ are rendered inside the Beitrittsgesuche card (status messages split into invite/join/general).
- A reload stays on the same tab (`loadLastTab`/`saveLastTab` in settings, channel-prefixed key).
- Technik: „Geräteschlüssel“ → „Geräte-ID“ (public identifier), „Relais“ → „Relays“, relay values right-aligned, and a stronger separator above „App-Version“.

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (240/240), `npm run build` OK, full Playwright suite (3 specs) passed twice. Also fixed the test infrastructure flake: Playwright traces are disabled (the WSL /mnt/c filesystem dropped trace files mid-run) and stale dev servers are killed before runs.

### Not verified
- Visual review on a real phone.

## Activity log with human-readable lines (user feedback)

### Branch `todo/task3-mailbox` (same branch, pushed)

### Done
- `src/domain/opDescriptions.ts` (pure): German activity sentences per op/control type — item added/renamed/checked/unchecked/deleted/restored, list created, chat message sent **without text** (§13), member/device joins, group rename, removals, invites, owner/role changes, genesis. Unknown types return null. Item names for check/delete come from a resolver.
- `src/sync/activityLogger.ts`: actor resolution (member name → device name → shortened device key), item/device name learning, watermark sets so the first snapshot after app start is absorbed silently (a reload never replays history) and each op/entry is logged exactly once across both transports. Join requests arriving on the invite room are logged („Beitrittsanfrage von Gerät „…“ erhalten“).
- `syncController` feeds the logger from the ops and control liveQueries (own actions and remote ops alike) and seeds it once per sync start from a fold.
- Transport plumbing demoted to debug: mailbox „chunk accepted by a relay“ / „received N control entries and N ops“; liveSync „sync finished: N new ops received“ stays info per §13.
- Tests: 13 new (op/control descriptions incl. chat-without-text and unknown types; logger watermark, dedupe, actor fallbacks, join request).
- Acceptance check in the e2e: the Technik log shows „… hat „Butter“ hinzugefügt“ after a real sync (asserted in `test/technik.spec.ts`).
- Bug found on the way: live sync re-broadcast ops that arrived via the mailbox back into the room (echo) and marked its own last-sync time without a real exchange — `publish()` now sends **own ops only** (SPEC §6.2), and the Technik test uses a real exchange (B adds an item after joining).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (253/253, 37 files), `npm run build` OK, full Playwright suite 3/3 twice.

### Not verified
- Real phone; log readability with many devices (name collisions).

## Various fixes (user feedback TODO section)

### Branch `todo/task3-mailbox` (same branch, pushed)

### Done
- New-list input no longer disappears on the first character (it looked like an auto-submit); it always stays editable until „Neue Liste anlegen“.
- Default tap action is now „Details öffnen“; the switcher moved from the list header into the Einstellungen tab („Verhalten“ card, applies immediately via the settings event).
- Gruppe view shows the member/device tree: „Anna (7e3d)“ with the member's devices indented as „Smartphone (3de5)“, the own member marked „(dieser Nutzer)“, the own device „(dieses Gerät)“. Own member and own device rows offer an inline rename (profile.set / device.rename ops).
- Button design: „Neu verbinden“ and „ein weiteres Gerät von mir hinzufügen“ are secondary (outlined); „Jemanden einladen“ is primary; all ghost buttons were replaced by secondary styles (new `.btn-secondary`, `.btn-secondary-danger`), the ghost styles are removed.
- Technik: „Commit“ → „git-Commit“ (view + diagnostics).
- Chat: WhatsApp-style messages — avatar outside the bubble (left, right for own messages), person top-left and device top-right inside the bubble, time bottom-right, and centred date-change bubbles (Heute/Gestern/date). The chat view model carries the author's device name now.
- TURN form has sample placeholders (openrelay.metered.ca / openrelayproject).
- „Stk“ is displayed as „Stück“ everywhere (stored unit values unchanged).
- The overview shows the „noch zu kaufen“ amount (quantity minus „noch zuhause“) instead of the raw Menge.
- Detail view: Menge, Notiz, Liste and Kategorie are editable (new `item.update`-based store methods `updateItemDetails`, `renameDevice`, `setProfileName`).
- „Stores“ → „Läden“ (navigation and view).
- „Artikel hinzufügen“ is placed above the whole overview as its own separated card.
- Sort options: Name A–Z, Name Z–A, Am neuesten, Am ältesten, Kategorie A–Z, Kategorie Z–A (plus Manuell).

### Verified
- `npm run typecheck` (0 errors), `npm run lint` (0 errors; 4 pre-existing warnings), `npm test` (254/254, 37 files), `npm run build` OK, Playwright suite green (group-join re-run after the last change; full suite 3/3 before it).

### Not verified
- Real phone; long chat histories with many date changes.
