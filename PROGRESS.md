# Progress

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

## Next
- Phase 2: One local list: add, tiles, check, undo, delete, Dexie (acceptance: survives reload and works offline).
