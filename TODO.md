# TODO List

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

## Navigation shell: replace bottom bar with a sidepanel

- [ ] Replace the current bottom navigation buttons (Liste / Chat / Gruppe / Mehr, built in Phase 14 per SPEC §8.1) with a modern sidepanel navigation.
- [ ] Resolve the mobile-first tension first (SPEC §12: 360 px width, one-handed use, primary actions near the bottom): propose an adaptive pattern — e.g. permanent sidepanel on wide screens, collapsible drawer (hamburger) on phones — instead of a desktop-style always-open panel on mobile. Show the proposal before implementing.
- [ ] Keep all current destinations reachable: Liste, Chat, Gruppe, Mehr (settings, stores, import, Technik); unread-chat badge must move with the entry; active item must be visually marked; keyboard/screen-reader accessible (SPEC §8.4 long-press alternative precedent).
- [ ] Spec note: SPEC §8.1 ("Bottom bar") and §12 are affected — after the user approves the new pattern, update SPEC.md so it stays the source of truth.
- [ ] Tests: navigation still renders all destinations, unread badge counts, active-route highlighting; existing tests that query the bottom bar are updated accordingly.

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

## Design overhaul
- [ ] The current design is lame — investigate how to make it look better. Candidate: Tailwind CSS (or a similar utility framework) with a reasonable default design. **Note: Tailwind is a new dev dependency, which per AGENTS.md needs explicit user approval before installing.** Alternatives to evaluate in the same investigation: CSS-only polish within the existing CSS Modules + custom properties setup (SPEC §12: mobile-first, rounded tiles, category colour accents, animations, light/dark themes, WCAG AA), and small UI tweaks (spacing, typography scale, better empty states, touch feedback) that need no new dependency.
- [ ] Deliverable of the investigation: a short written comparison (Tailwind vs CSS-only polish), a recommended direction with a mockup-level description of the new look, and a decision question for the user if a new dependency is proposed.
