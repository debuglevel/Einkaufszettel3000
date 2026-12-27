# TODO List

Read `SPEC.md` and `AGENTS.md` first. Section numbers below refer to `SPEC.md`.
 
## Current state
Live sync works through `src/sync/liveSync.ts` and `src/sync/syncController.ts` with a temporary pairing secret (card "Live-Sync" in `GroupView`). **If these files are missing, stop and tell the user.** Keep this behaviour working until task 2 replaces the pairing.
 
The features below look finished and have unit tests, but do not work between devices.
 
## Rules
- One task per branch and pull request, in the order below. Stop after each.
- A sync feature is **done only when a Playwright test with two separate browser contexts and a local test relay (`test/relay.ts`, §14) passes.** Unit tests with shared or fake storage do not count.
- IndexedDB and localStorage are **local to one device**. They can never carry data to another device.
- Never publish or connect to public relays in tests. Relay URLs must be overridable.
- Code that is written must be called by the running app. Check with a search for its imports.
 
## Task 1: Technik view (§8.9)
Problem: `features/technik/TechnikView.tsx` only reloads local data. "Neu verbinden" and "Jetzt synchronisieren" call `controller.refresh()`, and the sync time is made up.
 
- [x] Expose status from `syncController.ts`; add `syncNow()` (version vector exchange).
- [x] "Neu verbinden" calls `reconnectSync()`; "Jetzt synchronisieren" calls `syncNow()`.
- [x] Show the real last sync time, peers, connection path, relay states (`getRelaySockets()` from `trystero`), device key, ops per type, database size, persistent-storage state, app version and commit hash.
- [x] "Diagnose kopieren" includes these values and no secrets.
 
Done when: ~~two contexts show 1 peer and a last sync time that changes only after real data exchange.~~ **Done** - branch `todo/01-technik-view`, Playwright test `test/technik.spec.ts` (two browser contexts against the local relay `test/relay.ts`).
 
## Task 2: Control chain drives sync (§5, §6.1, Phase 10)
Problems:
- Ops use the constant group id `default-group`; the chain uses the genesis event id.
- `foldOps` is called without `controlState`, so no permission is enforced.
- `ensureControlChain` creates a genesis on **every** device that opens "Gruppe". A joining device therefore already has its own chain.
- The join link contains the **epoch key**. §7 forbids this.
 
- [x] One group context (genesis id, epoch key) used by ops, control chain, live sync and mailbox. Derive room id, password, payload key and topic with `deriveGroupKeyDerivations`.
- [x] Store control entries, ops and epoch keys per group. A joining device must not merge its own genesis into the joined chain.
- [x] Exchange control chains over Trystero before ops. Require the signed `hello` of §6.1 and ignore unauthorised devices.
- [x] Pass the control state to `foldOps` and to incoming op validation.
- [x] "Mich mit einem weiteren Gerät hinzufügen" follows §7 over a Trystero room derived from a random **invite secret**: join request, 4-character code, manual confirmation, NIP-44 welcome. Replace the local queue in `joinQueue.ts` and the local welcome in `joinFlow.ts` with network messages.
- [x] Remove the temporary pairing UI and secret. Data from before may be wiped only after asking the user in the UI.
 
Done when: ~~context B joins via the link, A confirms, B sees the history; a third context without approval receives nothing.~~ **Done** — branch `todo/task2-control-sync`, Playwright test `test/group-join.spec.ts` (three contexts against the local relay).
 
## Task 3: Nostr mailbox (§6.2, Phase 11)
Problems in `sync/mailbox.ts`:
- Events are signed and then discarded (`void event`). Nothing is published or subscribed, and the transport is never created.
- It serialises `op.content` instead of the whole signed event, so the reader rejects every op.
- The `expiration` tag is an ISO string; NIP-40 needs Unix seconds as a string.
- The reader keys chunks by index only, so devices overwrite each other.
- Plaintext is split by bytes (can cut a UTF-8 character) and each chunk is not valid JSON on its own.
- A new debounce replaces the pending ops, so earlier changes are lost.
- The outer key is the device key; §6.2 wants a random key per device and epoch.
 
- [x] Publish and subscribe with `SimplePool`. Each chunk is complete JSON, at most 24 KB, keyed by (author, `d`).
- [x] Publish this device's own ops from the database, not from the debounce argument. Debounce 5 s, flush on `hidden`, republish after 7 days.
- [x] Read on start, on foreground, on reconnect and by subscription; merge control entries first.
- [x] Mark ops as sent only after a relay accepted them.
- [x] Remove `syncEngine.ts` or make it the single coordinator of both transports.
- [x] Add a script that checks which public relays accept kind 30078; report the result to the user.
 
Done when: ~~A adds an item and **closes**; then B opens and receives it.~~ **Done** — branch `todo/task3-mailbox`, Playwright test `test/mailbox.spec.ts` (local relay).
 
## Task 4: Invite persons, removal, key rotation (§5, §7, Phase 12)
Depends on tasks 2 and 3.
- [ ] "Jemanden einladen": join request and welcome travel over Trystero **and** mailbox, so approval can happen later.
- [ ] Enforce invite expiry and `maxUses`; publish an op archive after approval (§7).
- [ ] UI to remove members and devices, with the warnings of §5.6.
- [ ] Removal carries `cutoffs` and `wrappedKeys` for every remaining device (§5.5). `sync/keyRotation.ts` currently only creates a new key locally; other devices never get it.
- [ ] Rejoin the room and republish under the new epoch; devices that were offline follow the chain.
 
Done when: with three contexts, the removed one receives nothing new, the others converge, including one that was closed during the removal.
 
## Report after each task
What works, how it was tested, what was **not** tested (real phone, public relays, different networks).



## Group sharing / joining from the UI (SPEC §7)

- [x] Problem: it is currently impossible to share/join a social group from the UI. The invite/join logic already exists in `src/sync/join.ts` (`buildJoinLink`, `encodeJoinPayload`, `decodeJoinPayload`, `confirmationCode`, `encryptWelcome`/`decryptWelcome`), but it is only used by `src/sync/join.test.ts` — no screen calls it.
- [x] Wire it up per SPEC §7: two actions in the Gruppe screen — "Mich mit einem weiteren Gerät hinzufügen" (any member) and "Jemanden einladen" (owner/admin only, check role via control chain).
- [x] Show each invite as QR code (render with the already-installed `qrcode` package) **and** as a copyable link (`<appUrl>#/join/<base64url(payload)>`), plus a Web Share API button.
- [x] Joiner flow: open link → validate/decode payload with zod → enter name (persons) and device name → generate key pair → send encrypted join request via Trystero room + mailbox topic derived from `secret` → show pending state ("Warte auf Bestätigung. Das Gerät, das dich eingeladen hat, muss die App einmal öffnen."). *(Implemented up to the encrypted join request; delivery currently goes through the shared channel database, not yet the Trystero/mailbox transports — see remaining work below.)*
- [x] Approver flow: show "X möchte beitreten" with the 4-character confirmation code (also shown to joiner), **manual confirmation always**, then append `member.add`/`device.add` and return the NIP-44-encrypted welcome (control chain + current epoch key); publish an op archive under the current epoch (SPEC §7.4). *(Op-archive publication still needs the mailbox transport wiring.)*
- [x] Joiner verification: chain's genesis id must equal `groupId` before accepting.
- [x] Tests: end-to-end invite → join → approve round-trip; invalid/expired link rejection; wrong `groupId` rejection.

**Remaining work (needs the still-unwired transports):**
- [ ] Deliver the join request and the welcome across devices via the Trystero room / Nostr mailbox topic derived from the invitation secret (the queue is channel-local today: it works between tabs of the same browser, not yet between two devices).
- [ ] Publish the op archive under the current epoch after approval (SPEC §7.4, needs relay pool wiring).
- [ ] Key rotation on member/device removal is not yet applied to the welcome path (no removal flow in the UI yet).


## Phase 19: Feature toggles per social group

- [ ] Implement `FeatureFlag` type in `src/domain/featureFlags.ts` (enum of flag ids, per-group state map)
- [ ] Add `group.feature.set` control op: `validateControlPayload` + `applyControl` integration (permission checked via `canApply`, reason `feature-disabled` when off)
- [ ] Extend `foldOps` in `src/domain/fold.ts` to reject ops when their feature flag is `false`; report `reason: 'feature-disabled'`
- [ ] Create UI toggle list in `Gruppe` screen (owner/admin only, German labels)
- [ ] Persist flags per group in IndexedDB; sync via existing SyncEngine mailbox topic
- [ ] Tests: toggle a feature on/off, verify it stays off after reload, verify ops rejected with `feature-disabled`, verify defaults
- [ ] Verify that all 197 existing tests still pass after changes

## Features that can be toggled (all enabled by default)
- [ ] Chat (§8.8)
- [ ] Recipe import (§11)
- [ ] Store view & availability learning (§9)
- [ ] External product search (§10)
- [ ] Multiple lists filter (§8.2)
- [ ] GPS / store suggestion (§9)

## Other pending items
- [ ] Fix any lint/typecheck errors after Phase 19 implementation
- [ ] Run full build + test suite after changes
- [ ] (Optional) Prepare Phase 20 specification if/when auto-continue triggers


## Audit: modules only used in tests

- [ ] Check whether further code exists that is only used in tests (like `src/sync/join.ts`, which no screen imports). Method: list all exported functions/modules per file (grep `export`), then grep the whole `src/` tree for non-test importers of each; flag everything with zero non-test usages.
- [ ] For every flagged module, investigate and document **why** it is unused (phase planned but UI never wired, superseded, leftover, or feature gap) and **how** it should be wired into the UI: which screen/entry point per SPEC (e.g. §7 invitations → Gruppe screen, §9 stores → Mehr/Store view, §10 providers → detail view), which store/hook calls it needs, and which ops it should produce.
- [ ] Turn each documented gap into its own actionable TODO item (like the "Group sharing / joining from the UI" section above) instead of one big lump; mark truly dead code for deletion (no dead code per SPEC §14).

## Design overhaul
- [x] The current design is lame — investigate how to make it look better. Candidate: Tailwind CSS (or a similar utility framework) with a reasonable default design.


## Technik view: connected peer count

- [ ] Show how many peers are currently connected in the Technik view (SPEC §8.9 already lists "Trystero room peers with connection path" — add a prominent count, not only the per-peer list).
- [ ] Live count per group/room that updates on `onPeerJoin`/`onPeerLeave` and on transport reconnect; German label (e.g. "Verbundene Geräte: X"), also state 0 explicitly ("Verbundene Geräte: 0").
- [ ] Base it on the same connection state as the presence dots (§8.7: verified hello, heartbeat 15 s / offline after 40 s) so the number never contradicts the members screen; if the two sources differ, show both (live room peers vs. presence-active devices).
- [ ] Tests: count increments/decrements on simulated peer join/leave; label renders in German; 0-peer state renders.

## Technik view: in-app log (collapsed by default)

- [ ] Show the app log in the Technik view as a **collapsed-by-default** section ("Log", same pattern as the collapsed "Verlauf" in the detail view, §8.5).
- [ ] The current `createLogger` (§13) only writes to the console — extend it to also buffer recent entries in a bounded in-memory ring buffer (e.g. last 200) so the UI can render them; keep console output unchanged.
- [ ] Each entry: timestamp, level (debug/info/warn/error), namespace (`sync`, `p2p`, `relay`, `ops`, `crypto`, `import`, `geo`), message. Provide a level filter and reuse the "Diagnose kopieren" pattern with a copy button.
- [ ] Never display secrets — the §13 rule (no keys, invite links, message text, coordinates) must hold for the on-screen log, not only for the console.
- [ ] Tests: entries captured from the logger, section renders collapsed by default, expanding shows newest entries, cap is respected, copy output contains no secrets.

## Previews: `/preview/` lists nothing

- [ ] Investigate why the preview listing at `<site>/preview/` shows nothing. What exists today: `.github/workflows/deploy.yml` builds `main` to the site root, then for every `refs/remotes/origin/phase/*` branch builds a worktree (`npm ci && npm test && VITE_CHANNEL=<name> npm run build`) into `/preview/<name>/` and finally writes `preview/index.html` containing one `<li>` link per successfully built branch. `.github/workflows/preview.yml` only triggers `gh workflow run deploy.yml --ref main` on pushes to `phase/**`.
- [ ] Candidate causes to check, in order: (1) Did "Deploy to GitHub Pages" ever run successfully, and is Pages source set to "GitHub Actions"? (2) Did a "Refresh previews" run appear after each phase push, and did its `gh workflow run` step succeed? (3) The per-branch build runs the full test suite — a branch whose tests fail is skipped with only a `::warning::`, so red branches never appear in the list; check the run's step summary for `- FAILED <branch>` lines. (4) If the deploy ran before phase branches existed and no later deploy succeeded, `index.html` is stale/empty. (5) Deleted branches: on `delete` events the `if` in preview.yml can skip, leaving stale entries.
- [ ] Deliverable: findings (which of the above is the actual cause, with run URLs/log excerpts), then a fix proposal — e.g. skip or trim the per-branch test run so previews build even when tests are red, surface failed branches on the listing, add a manual "Refresh previews" dispatch instruction to the README — and, after approval, the fix itself (`.github/workflows` changes need explicit user approval per AGENTS.md).

## Navigation shell: replace bottom bar with a sidepanel

- [ ] Replace the current bottom navigation buttons (Liste / Chat / Gruppe / Mehr, built in Phase 14 per SPEC §8.1) with a modern sidepanel navigation.
- [ ] Resolve the mobile-first tension first (SPEC §12: 360 px width, one-handed use, primary actions near the bottom): propose an adaptive pattern — e.g. permanent sidepanel on wide screens, collapsible drawer (hamburger) on phones — instead of a desktop-style always-open panel on mobile. Show the proposal before implementing.
- [ ] Keep all current destinations reachable: Liste, Chat, Gruppe, Mehr (settings, stores, import, Technik); unread-chat badge must move with the entry; active item must be visually marked; keyboard/screen-reader accessible (SPEC §8.4 long-press alternative precedent).
- [ ] Spec note: SPEC §8.1 ("Bottom bar") and §12 are affected — after the user approves the new pattern, update SPEC.md so it stays the source of truth.
- [ ] Tests: navigation still renders all destinations, unread badge counts, active-route highlighting; existing tests that query the bottom bar are updated accordingly.


## UI text and layout fixes (user feedback)

- [x] Joiner pending screen: replace the doubled "Warte auf Bestätigung" text with „Jemand aus der Gruppe muss dich unter „Gruppe“ bestätigen. Zeige ihm den folgenden Code, damit er weiß, dass wirklich du es bist: <code>“.
- [x] Approver request row: „Ein Gerät namens „links“ möchte beitreten. Lass dir von der Person ihren Bestätigungs-Code zeigen; er sollte wie folgt sein: C7FF. Wenn nicht, handelt es sich um jemand anderen!“
- [x] Join success: „Du bist der Gruppe „Einkaufsgruppe“ beigetreten.“ instead of name on a second line.
- [x] Sub-headings (Beitrittsgesuche, Teilen, …) must not be rendered in CSS uppercase.
- [x] Invite button label: „ein weiteres Gerät von mir hinzufügen“.
- [x] Card label „Teilen“ → „Einladungen“.
- [x] Mitglieder list: the current device is marked as „abcd (dieses Gerät)“.
- [x] „Beitritt bestätigt.“ appears inside the Beitrittsgesuche card.
- [x] A reload stays on the same tab.
- [x] Technik: „Geräteschlüssel“ is called „Geräte-ID“ (it is a public identifier).
- [x] Technik: „Relais“ is called „Relays“.
- [x] Technik: the Relays values are aligned to the right.
- [x] Technik: a slightly bigger separator above „App-Version“.

## Various
- [x] Adding a new list is already submitted when the first character was typed in.
- [x] The default action for tapping an item should be "details". move the switcher into the settings tab.
- [x] In the Gruppe view, show the users and devices as follows:
Anna (7e3d)
  Smartphone (3de5)
  Desktop (8de4)
Harold (8ea1) (dieser Nutzer)
  iPhone (347b)
  iPad (7ed4)
- [x] In the Gruppe view, if an entry is "dieses Gerät" oder "dieser Nutzer", you can change the name.
- [x] "Neu verbinden" should be a secondy button design.
- [x] "ein weiteres Gerät von mit hinzufügen" should be a secondy button design.
- [x] "jemanden einladen" should be a primary button design.
- [x] "Commit" should be "git-Commit"
- [x] change all ghost button designs to secondary button design.
- [x] The chat window should basically look like WhatsApp: Avatar left (or right if own) of the chat bubble (but outside). User name on the top left inside the bubble. Device name on the top right inside the bubble. Time on the bottom right inside the bubble. Mark date changes with a chat bubble in the center.
- [x] add a sample turn server (Google?) as placeholder.
- [x] the "Stk" abbreviation should be "Stück".
- [x] the overview should display the amount in "noch zu kaufen" rather than "Menge".
- [x] In Detail view, the "Menge", "Notiz", "Kategorie" and "Liste" must be editable.
- [x] "Stores" should be "Läden".
- [x] "Artikel hinzufügen" should be placed above the whole overview and then separated.
- [x] sort by "Name A-Z, "Name Z-A", "am neusten", "am ältesten", "Kategorie A-Z", "Kategorie Z-A".
- [ ] Umbenennen should be a pen icon button. If there is a "Inhaber" badge, show it before the badge. Check if it could be a renamed that somehow shows up in-place of the name instead of showing a separate text input.
- [ ] it seems that the device id gets renamed? or is the device is never shown at all?
- [ ] always show the device id and the device name together. like:
Geräte-ID: "Smartphone" 6edf
(dieses Gerät) "iPad" 5424
- [x] there are "btn-soft", "btn-primary" and "btn-secondary" used. only "btn-primary" and "btn-secondary" should be used. the designs of secondary design and soft should be swapped.
- [x] the chat bubbles are good now. but the time should be on the same line as the last line of the chat message - not on a new line.
- [ ] the own chat bubbles are invisible (or white on white)
- [ ] the user name is not shown in the chat bubble anymore. instead, the device name is shown twice.

## Rename as pen icon with in-place editing (user feedback)

- [x] „Umbenennen“ is a pen icon button, shown before the role badge.
- [x] The rename edits the name in place (the name itself becomes the input; Enter/blur saves, Escape cancels) instead of a separate text input row. The pen prefills the current name (never the id), and device labels always show the id next to the name („Laptop (3818)“) so no id is lost when a device is renamed.

## Wipe-then-create fix (user feedback)

- [x] After a device wipe, peers could republish their control chain into the emptied database before the reload; the device then had a chain without its own epoch key and „Gruppe erstellen“ failed with „Für diese Gruppe fehlt der Gruppenschlüssel“. Fixes: the leave flow stops sync (transports + watchers) before wiping; `ensureGroupContext` checks join-pending first and discards a stale foreign chain (device not part of it) instead of failing; `create()` treats a not-yet-complete context as “not ready”; a meta watcher restarts sync when the epoch key lands; restarts are serialized (concurrent creates interleaved transports).
- [x] The technik e2e last-sync assertion got a 60 s window (the old 30 s timed out on a loaded machine).

## First-start onboarding (user feedback)

- [x] On the first start (no group) the app asks: „Alleine verwenden“ (create a new social group, group name editable) or „Gruppe beitreten“. Joining offers the QR-code camera scan (platform BarcodeDetector, graceful hint + link entry where unsupported) and the manual link field; both route into the existing join flow. The automatic silent genesis is suppressed while the choice is open (join-pending marker) and sync starts as soon as a group appears.
- [x] The automatic genesis creation now happens only after the explicit choice; the acceptance tests bootstrap the solo group through the onboarding.
- [ ] Not verified on a real phone: the camera scan with the OS camera permission dialog.

## Leave group and wipe device (user feedback)

- [x] New „Gefahrenzone“ card in the Technik view: „Gerät abmelden und Daten löschen“ with a two-step confirmation. It appends the `device.remove` control entry (self-removal is allowed, SPEC §5.3), publishes it strictly — the new `publishNowStrict` throws when no relay accepted the chunks, so an offline device never wipes itself — and only then destroys all local data (IndexedDB, channel localStorage keys + theme, sessionStorage, caches) and reloads. Retrying after a failed publish works (the entry is not appended twice).
- [x] Tests: `publishNowStrict` accept/reject, `canApply` device.remove permissions (self, own member, foreign, unknown), `wipeDeviceData` storage/database wipe.
- [ ] Not verified on a real device: the full leave-and-wipe flow with two real devices.

## Tile polish and list sorting (user feedback)

- [x] The colored accent bar on the tile’s left edge is removed.
- [x] Tile text scales with the tile: on mobile unchanged (small), on desktop noticeably bigger (name, quantity, note and the watermark emoji grow responsively).
- [x] New sort modes „Liste A–Z“ and „Liste Z–A“ (by list name, item name within a list).

## Detail view: Speichern and Abbrechen (user feedback)

- [x] The detail view stages edits locally again: „Speichern“ (primary button) writes all changed fields in one op and closes the view, „Abbrechen“ discards and closes. „Zu kaufen“, „Gekauft“/„Reaktivieren“, „Löschen“ and the symbol picker stay immediate actions.
- [x] Clearing „Noch zuhause“ with 0 now stores null (the schema previously rejected amount 0 — the op would have been dropped); fold test added.

## OS emoji palette in the picker (user feedback)

- [x] The emoji picker has a free-text input: the OS palette is reachable through it (mobile keyboard emoji page, Windows Win + ., macOS Ctrl+Cmd+Space) since no Web API can open those pickers; the first full emoji sequence is extracted automatically (Unicode property escapes incl. flags, keycaps, skin tones, ZWJ sequences) and accepted immediately. The curated grid stays as fast picks.

## Item symbols, menu and unit simplification (user feedback)

- [x] Items get their own symbol shown as a background watermark on the tile (extensible `ItemSymbol { kind: emoji }`, additive op field; old app versions strip it gracefully).
- [x] The name is guessed from the typed item name (German lexicon ≈130 entries; exact → substring → fuzzy Levenshtein for typos); the user can pick manually („Symbol wählen“ in the item menu and detail view) and the choice is remembered per normalized name for future additions.
- [x] Watermark style setting in „Einstellungen“ with live previews: gedeckt (default), monochrom, entsättigt, bunt.
- [x] Long-press on any tile (including „abgehakt“) opens the item menu; for checked items it offers „Reaktivieren“, „Symbol wählen“; menu buttons have spacing.
- [x] Tile text is prominent and centered (name, quantity right below, then note); quantities display “empty” for Stück/Dose/Packung/Flasche/Bund (Stück stays the canonical stored value) and „Liter“ for l.

## Tile and detail-view batch (user feedback)

- [x] Four square tiles per row (compact tile layout with small ⋯ button, two-line name).
- [x] „Abgehakt“ tiles: identical content to open tiles (no timestamp, no strikethrough), only a gray background; tap opens the detail view, a long press re-activates the item.
- [x] The item note is shown in the overview tiles.
- [x] Detail view: all „Speichern“ buttons removed — selects save on change, number and text fields commit on blur/Enter.
- [x] „Zu kaufen“ moved below „Noch zuhause“; a „Löschen“ button deletes the item and closes the view; a checked item offers „Reaktivieren“ instead of „Gekauft“.
- [x] The category dropdown shows the category emoji.

## Reload-safe URLs (user feedback)

- [x] The URL hash encodes the active view (`#/liste`, `#/chat`, …): switching tabs updates the hash (back/forward works), a reload or a shared link reopens that view, and the join link flow (`#/join/…`) is unaffected.

## Grouping configuration (user feedback)

- [x] A „Gruppierung“ button next to „Listen“ in the overview header opens a new full-screen view where the groupings „Nach Liste“ and „Nach Kategorie“ can be enabled/disabled and reordered (up/down). The configuration persists locally (zod-validated).
- [x] With groupings enabled, the overview renders hierarchical group headings (list names alphabetically, categories in aisle order) with the tiles below; nested grouping applies in the configured order. The „Abgehakt“ section stays ungrouped.

## Item history („Verlauf“) fixed (user feedback)

- [x] The history was always empty: it parsed the op content with a nested `body.hlc` that never exists (the content is the flat signed op body). Now it reads the real shape, so entries appear.
- [x] Entries show what happened in German (Erstellt/Gekauft/Zurückgeholt/Geändert/Gelöscht/Wiederhergestellt) plus details (new quantity, note, which fields changed), when (full date+time), and by whom: person name with device name (“Anna (Smartphone)”), device name only, or the short device id as last resort. Stable event-id list keys replace the colliding time keys.

## Checked items as tiles (user feedback)

- [x] The "Abgehakt" section uses the same square tiles as the open items, but with a gray background, struck-through name and the relative checked time as subtitle; tapping a checked tile un-checks it (undo), the menu still offers delete.
- [x] Ordinary tiles are white (unchanged) and square now (two columns on all screen sizes).

## Delete lists and default list name (user feedback)

- [x] Lists can be deleted (🗑 next to each list in the filter overlay, not for the default list): every item of the list — open and checked — moves to the default list first, then the list is deleted (`list.delete`).
- [x] The default list is named „alles mögliche“; a guarded one-time migration renames existing stores that still use the old default name „Einkauf“ (meta flag prevents repeats).
- [ ] Not verified: migration on the real existing device data.

## Rename lists (user feedback)

- [x] Lists can be renamed: a pen next to each list in the "Listen" filter overlay opens the shared inline editor; it appends a `list.update` op (domain support already existed), and the Technik log describes it as "hat die Liste in „…“ umbenannt".

## Tab order (user feedback)

- [x] Tabs reordered to Gruppen, Listen, Chat, Läden, Rezept, Einstellungen (was "Mehr"), Technik.

## List filter layout (user feedback)

- [x] The "Alle" and "Keine" buttons in the "Listen" filter overlay sit above the checkbox list.

## Overview shows all checked items (user feedback)

- [x] Below the open items the overview has a separated "Abgehakt" section listing every checked item of the visible lists (newest first, respecting search/list/tag filters), each with a relative time and a "Rückgängig" button; the empty state only appears when there is nothing open and nothing checked.

## Detail view: "Gekauft" returns to the overview (user feedback)

- [x] Clicking "Gekauft" in the item detail view checks the item and closes the detail, returning to the overview (undo for the purchase stays available there).

## Chat shows person name and device name (user feedback)

- [x] The chat bubble header now shows "Anna (Smartphone)" — person name plus device name. Underlying bug fixed: the chat resolved profiles by device pubkey although profiles are keyed by member id; `selectChatMessages` now receives the device-to-member mapping from the control chain (new controller method `getMemberIdsByDevicePub`). Without a profile name only the device name is shown.

## Consistent id style (user feedback)

- [x] All shown ids (member id, device id, group id, Technik device key) use the same style: `font-mono` and muted text color.

## Chat bubble visibility and name display (user feedback)

- [x] Own chat bubbles were white on white: `bg-primary-button` had no Tailwind token (the CSS variable existed only for `.btn-primary`); the token is now mapped in `@theme inline`, so own bubbles render solid blue with white text.
- [x] The device name was shown twice and the person name not at all: the author name falls back to the device name when no profile is set — the top-right device name is now only rendered when it differs from the author name.

## Button set, device labels and chat time (user feedback)

- [x] Only `btn-primary` and `btn-secondary` are used: the `soft` design is removed and the `secondary` design swapped with it (secondary is now the tinted style); danger buttons become a tinted secondary-danger variant.
- [x] Device rows always show device name and device id together in the form „Smartphone“ 6edf (unnamed devices show only the id), plus „(dieses Gerät)“ on the own device.
- [x] Chat: the time sits on the same line as the last line of the message (wrapped text flows around it), together with „noch nicht gesendet“.
- [x] Pen-icon rename and in-place editing re-verified on the Gruppe view (pen before the role badge; name edits in place).

## Activity log with human-readable lines (user feedback)

- [x] The in-app log shows who did what: item added/renamed/checked/unchecked/deleted/restored, list created, chat message sent (without text), member/device joined, group renamed, member/device removed, invites created/revoked, owner/role changes, genesis — in German (SPEC §1), actor resolved from the control chain (person name → device name → shortened device key).
- [x] Transport plumbing („received N control entries and N ops“, „chunk accepted by a relay“) is debug level; „peer connected“/„connection lost“/join request/„sync finished (counts)“ stay info per SPEC §13.
- [x] A reload never replays the history: the first snapshot after app start is absorbed silently, afterwards every new op/control entry is logged exactly once (watermark sets, shared across live sync and mailbox).
