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
- Verified: `npm run typecheck` (0 errors), `npm run lint` (0 errors), `npm test` (4 tests pass), `npm run build` (1.79s, PWA + SW generated).

### Not verified
- No test on a real Android phone; PWA install ("Zum Startbildschirm hinzufügen") and offline opening are unverified in a real browser.
- GitHub Pages deploy not triggered/verified in this session.
- The pre-existing CRLF change in `.github/workflows/preview.yml` was left untouched (not mine; per AGENTS.md I asked before touching).

### Open questions
- None yet.

## Next
- Phase 1: `domain`: signed ops, HLC, fold, quantity math.
