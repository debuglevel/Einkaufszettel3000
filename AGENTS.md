# Instructions for the coding agent

`SPEC.md` is the source of truth. App: Einkaufszettel3000.

## Workflow
1. Read `PROGRESS.md` (create it if missing) to find the current phase.
2. Read `TODO.md` (create it if missing) for user-requested pending tasks. After the current phase is finished, work the top unchecked item there before starting the next SPEC phase; check it off when done and record blockers in `PROGRESS.md`.
3. Read `SPEC.md` §1–§3 and the sections relevant to that phase.
4. Write a short task list, then implement **only that phase**, in small steps.
5. Write tests for domain logic before or with the code.
6. Run `npm run lint && npm run typecheck && npm test && npm run build`. Fix every error.
7. Update `PROGRESS.md`: what is done, what was not verified, open questions.
8. Open a pull request (see Git), report changes; once the branch is pushed, **continue immediately with the next phase** — never pause to ask "when ready" or wait for user confirmation, PR creation, or merge (for example, when `gh` auth fails or the branch was not merged by the user).

8. **Auto-continue:** Once a phase is pushed and PROGRESS.md updated, begin the *next* phase immediately — no summary-only reply, no waiting for `gh` auth, no asking "when ready". Record blockers in PROGRESS.md and keep going.

## Rules
- Never disable a test, lint rule or type check to get green. No `any`, no `@ts-ignore`.
- Do not guess library APIs: check the types in `node_modules`.
- No backend, no proxy, no new runtime service, no new dependency without asking.
- UI text in German, code in English.
- Never log secrets. Validate all external data with zod.
- Say clearly what you could not test (real phone, public relays, different networks).
- If the same problem fails three times, stop and explain it.
- **Continue-mode note:** when `gh`/GitHub auth is unavailable or a PR cannot be opened or merged, do not pause to ask "when ready" — record what could not be done in `PROGRESS.md`, confirm the branch is pushed, and continue immediately with the next phase. Phase work never waits on PR creation, user confirmation, or merge.

## Git
- Start every session with `git status` and `git log --oneline -10`. If there are uncommitted changes you did not make, ask before touching them.
- Never work on `main`. One branch per phase: `phase/<nn>-<short-name>`, created from an up-to-date `main`.
- Do not use abbreviations in variable names, function names, parameter names, or JSON keys. Name them so they are useful and readable (e.g. `groupId`, not `gId`; `epochKey`, not `eKey`; `memberId`, not `mId`).
- Commit small, coherent steps. Each commit builds and passes tests.
- Use Conventional Commits in English: `feat(lists): add list filter`, `fix(sync): ...`, `test:`, `refactor:`, `docs:`, `chore:`. The body explains why, if not obvious.
- Before committing, review `git diff --staged`. Stage files by name, not with `git add .`.
- Never commit secrets, keys, invite links, backups, `.env`, `node_modules`, `dist` or test reports. Keep `.gitignore` current. Always commit `package-lock.json`.
- Never rewrite published history: no force push, no rebase or amend of pushed commits. No `git reset --hard`, `git clean` or branch deletion without asking.
- Never use `--no-verify`.
- To finish a phase: update `PROGRESS.md`, push the branch, open a pull request (what changed, how it was tested, what was not tested) if possible. **The user merges later.** Merging to `main` deploys the app. Continue with the next phase even if the branch was not merged (for example, when `gh` auth fails).

## Branch previews
Pushing `phase/*` publishes a preview at `<site>/preview/<branch-with-dashes>/`. It shares the web origin with the live app, so:
- Prefix the IndexedDB name, all localStorage keys, cache names, the Trystero `appId` and the Nostr topic derivation with `import.meta.env.VITE_CHANNEL ?? 'live'`. A preview must never read or migrate live data.
- The live service worker must not handle preview URLs (`navigateFallbackDenylist: [/\/preview\//]`), and a service worker must only delete caches of its own channel.
- Show a visible "Vorschau: <branch>" badge when `VITE_CHANNEL` is set.
- Do not change files in `.github/workflows` without asking.