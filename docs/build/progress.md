# Web Port — Progress Log

The single place for **status**. The plan ([review-and-architecture.md](./review-and-architecture.md)) holds
instructions only; don't write status into it. Update this file at the end of every work session.

---

## 1. Status by step

| Step | Title | Status | Exit gate | Notes |
|---|---|---|---|---|
| 0 | Baseline and tooling | Done (verified) | All gates green 2026-11-28 | Git repo + baseline commit; Electron installed; typechecks green; `test:baseline` added. |
| 1 | Security | Done (reported) | `test:server` security 5/5 | Re-verify with QA checklist §1 by hand. |
| 2 | Terminals | Done (reported) | `test:server` PTY 1/1 | Manual browser check (type `dir`, refresh) not yet recorded. |
| 3 | Office engine on server | Done (reported) | All gates green; `server-hive` 3/3 | Electron launch + browser manual check (3.6) not done — needs an engine CLI and a separate Electron profile. |
| 4 | Shared IPC contract | Mostly done | All gates green; server tests 58/58 | Shared by both apps: everything except the Slack/webhook/Telegram/trigger-history group (22), which has honest read-only stand-ins on the server, and `voice:terminal` / `hive:textSearch` (no handler in the desktop app either — upstream). Porting the inbound group means moving ~1,000 lines of desktop Slack/webhook state together (needs a desktop runtime check, B-ENV-4). |
| 5 | Browser replacements | Done (verified) | Headless Edge: picker, upload bytes, clean console | Folder picker, uploads (drop/paste/"+" via drop:saveFile + base64 wire), openExternal, notifications, honest answers for login item/close/sleep/voice, reveal, trash refused. Desktop-only controls hidden in web mode (T15). |
| 6 | Orchestration / observability | Done (verified) | `orchestration.test.cjs` 5/5, restart test | Real task card (6.1), approvals enforced via Ask me (6.2, D6), observability persisted + scrubbed (6.3). |
| 7 | Packaging and docs | In progress | `server-static` 6/6; headless Edge on `start:web` | Done: 7.3 one-port serving + cookie auth, 7.4 `start:web` (via tsx, D20), 7.5 README, 7.6 static tests. 7.1 native modules fixed in code (D23, uncommitted), Electron GUI launch unverified. 7.2 `build:server` script added (D24, uncommitted), not run or wired into `start:web`. Fresh-clone rehearsal not done. |

Status values: Not started · In progress · Done (reported) · Done (verified) · Blocked.
"Verified" means the exit gate **and** the matching QA checklist sections passed and were recorded.
**No step is fully "Done (verified)" yet:** the QA checklist has 0 of 156 items recorded.

### Gate results — 2026-11-29 (with the uncommitted step 7.1/7.2 changes)

| Gate | Result |
|---|---|
| `npm run typecheck` (node + web) | Pass |
| `npm run typecheck:server` | Pass |
| `npm run test:baseline` | Pass — 814/922, 97 known failures, 0 new |
| `npm run test:server` | Pass — 58/58 |
| `npm run build` (Electron) | Pass |
| `npm run build:web` | Pass |
| `npm run build:server` | Pass — `out/server/index.cjs` 1.4 MB; boots on a temp `MD_DATA_DIR` (`MD_NO_GOD=1`, port 3399), `/api/health` 200 `{"ok":true,"version":"0.6.0"}` |


### Gate results — 2026-11-29 (Muse (Meta AI) sandbox run, Linux — signed QA run)

Independent re-run from the GitHub ZIP of `main` @ 3733e60 (code @ acea8e6), Node 24.22.1, throwaway data dirs.
Full detail and per-item marks: `qa-checklist.md` §0, §1, §16 and its sign-off section.

| Gate | Result |
|---|---|
| `npm run typecheck` (node + web) | Pass (after the documented `.tools` Vite setup) |
| `npm run typecheck:server` | Pass |
| `npm run test:server` | Pass — 58/58, 0 skipped (production suite active after `build:web`) |
| `test/ipc-coverage.test.cjs` | Pass |
| `npm run test:baseline` | Linux: 812/898, 85 failing, 6 NEW — all six are Windows-only tests (win-cmd-shim, windows-command-fallback, Codex hook path-with-spaces, hive-runtime-path, agent-exit-signal e2e, git-diff symlink race); 18 baseline failures pass on Linux (symlinks). Not a regression finding; Windows revalidation still stands. |
| `npm run build:web` / `build:server` | Pass — bundle boots under plain Node, `/api/health` 200 v0.6.0 |
| Live §1 security checks (bundle) | Health 200 no token; config 401 no/wrong token; text/plain POST 415; evil Origin 403; evil Host 403; `MD_API_HOST=0.0.0.0` refuses to start; `.api-token`/`.secret-key` mode 600; config body carries only `has…` flags |
| Live §16 packaging checks (bundle) | One port UI+API, no CORS headers; deep link 200; traversal 404 no leak; SIGINT clean stop, no orphans |

Linux-only build note: `node-pty` ships no Linux prebuild, so it was compiled from source here; on Windows the shipped prebuild is used. This run partially covers **T5** (fresh-clone rehearsal — done on Linux from the ZIP, Windows clone rehearsal still open) and **T7** (steps 0–2 automated parts; the by-hand browser parts are still open). QA checklist now stands at 25 `[x]` + 3 `[!]` of 156, all from this signed run.


### Build — trace mode (2026-11-29, Muse (Meta AI), signed)

User direction: Michael (the god orchestrator, `godProvider` default `claude`, `godModel` default `claude-opus-5-5`) plans and delegates; worker agents execute individual items; results are audited through observability. Verified in code: that structure already holds (god spawn uses god command/model, workers via spawn-requests + task ledger, approvals enforced via Ask me, observability task trace). The missing piece was a durable trace: CLI tool spans lived only in an in-memory ring (200/agent, lost on restart).

- `src/main/config.ts`: new `traceMode?: boolean`, **default `true`** in DEFAULTS. Set `false` to keep spans in memory only.
- `src/main/telemetry.ts`: new `onToolSpan(cb)` feed, fired for every ingested CLI `tool_result` span (mirrors `onApiError`).
- `src/server/index.ts`: trace-mode wiring — spans are recorded into the persisted observability store (`kind: 'tool'`, secret-scrubbed details: tool, success, durationMs, sessionId), broadcast live and kept across restarts, so the app can be reviewed while agents work in the background. Gated on `readConfig().traceMode !== false`.
- `test/telemetry-trace-mode.test.cjs`: new — OTLP tool_result → onToolSpan carries tool/success/duration/session; unsubscribe stops the feed; wiring asserted against source. 2/2 pass.
- Gates (Linux sandbox): typecheck 0 · typecheck:server 0 · test:server 58/58 · test:baseline 843/926 with 2 NEW failures, both pre-existing Windows-only items from the signed QA run (Codex hook path-with-spaces, git-diff symlink race) — no regression from this change.


### Issue review + §1 completion + UI-mode check (2026-11-29, Muse (Meta AI), signed)

- **§1 is now fully covered except two items:** WebSocket from a foreign Origin refused live (403 on upgrade; local origin connects); server log searched after a live `providerKey:set` — the key value never appears; token-in-URL removal code-verified in `src/renderer/src/api/client.ts` (value moved to sessionStorage, `history.replaceState` strips it — browser revalidation open); upload cap proven by the new `test/uploads-cap.test.cjs` (64 MB cap in `drop:saveFile`, over-cap rejected "file too large to persist"). Still open in §1: LAN reachability (needs a second machine) — the server binds 127.0.0.1 by default and refuses non-loopback binds without `MD_ALLOW_REMOTE`.
- **UI mode check (user request):** the cleaner side-pane layout of the original app is NOT a separate mode that the web build lacks. The web build runs the original renderer unchanged: the layout in `src/renderer/src/App.tsx` always renders the side pane — Michael gets the Command Center panel, every other agent gets the detail panel with Terminal / History / Git / Messages / Traces tabs, resizable via the splitter. Web mode hides only the window menu button and the update toast (`isWebHost()` gates). With trace mode on, the pane's Traces tab and the observability views are also the live review surface for background CLI work. No incorporation work was needed; if a different original screen is meant, it needs identifying by name or screenshot.
- **Remaining documented issues, classified:** needs the user — T3 (`start:web` tsx vs bundle decision), T13 (port Slack/webhook/Telegram inbound vs keep stand-ins), T14 (reset/voice/textSearch channels), T17 (move repo out of OneDrive), T18 (Developer Mode, optional). Needs Windows/his machine — T4 (Electron GUI launch), T5 (Windows fresh-clone), T8 (onboarding with a real engine — starts Michael on his Claude subscription), T9–T11 (full QA, desktop regression, cross-browser), B-ENV-4 GUI half. Agent-doable next — T7 by-hand parts in a real browser, T12 (live scheduler/heartbeat/sleep-wake checks with a fake CLI), T16 (worker parity gaps, partly depends on T13). Known unit-test failures: 97 in the baseline file, all pre-existing upstream/Windows-environment items — not port regressions (see §3).


### Restart recovery proven; browser-QA limit recorded (2026-11-29, Muse (Meta AI), signed)

- **T12 (partial): server restart recovery of state — proven live.** Onboarding completed over WS RPC (`config:ensureHome` + `config:update`), a hive task added, then the production server was SIGKILLed mid-work and restarted on the same data dir: config came back with `onboardingComplete: true` and the same harness home, the hive task survived (harness re-keyed it `MRH-1`, writer alias preserved), and the office engine auto-started (`/api/office/status` running). QA §2 "Restart server, reload page" is marked `[!]` — the page half still needs a real browser. Still open in T12: scheduler timers firing, heartbeat quiet-floor, agent sleep/wake and sleeping-agent recovery — all need a live agent process.
- **T7 browser parts cannot run in the Linux sandbox:** the only Chromium available here is the Hatch CVM payload (`/opt/meta-chromium`), which refuses to start outside its runtime ("WebGL domain policy is required"), and a cloud browser cannot reach the sandbox's localhost. The by-hand browser items therefore stay open for the user's machine, same bucket as T4/T5/T8. Everything provable without a browser is now done: §0 gates, §1 security (complete bar LAN), §16 packaging, trace mode, upload cap, restart recovery.


### Orchestration lifecycle proven live with a fake CLI (2026-11-29, Muse (Meta AI), signed)

- **T12 (second part): the god → worker delegation loop works end to end on the web server.** On a throwaway hive with a fake CLI (`fakecli`, a shell script) on PATH: a spawn-request JSON filed in the hive's god queue (`hive/spawn-requests/`) was consumed within one tick (1.5 s) and archived to `.done`; the worker registered as `worker-qa-orch-1` (name "Fake Worker", role temp); its process started with the full harness system prompt and an isolated worktree (one worktree retry logged on the way); the objective was delivered to the worker's inbox as a message from `god` with the [TEMP JOB] framing and done-reporting instructions; `workers:list` showed it live with job, model, age and idle time; `workers:stop` ended the process and archived the worker in the registry. Provider note: with no provider named in the request, the launch fell back to the god provider (claude) for args/model — recorded here so nobody mistakes the fake CLI's run for a Claude session; it never contacted any model.
- QA §6 "Michael delegates to another agent" is marked `[!]` on this basis — the delegation machinery is proven; Michael doing it himself from the UI with a real engine is the open half (T8).
- **T12 still open:** scheduler/mission timers firing, heartbeat quiet-floor, AgentDemand sleep/wake of a lasting agent, and a sleeping agent's recovery across a server restart — all need a long-running or real agent session.


### Kraken Village theme added (2026-11-29, Muse (Meta AI), signed)

- **New season: `kraken`.** The theme system in this repo is the season axis (`design/season.ts` + `season.css`, config `seasonalTheme`) — Halloween was the only season, and the floor theme registry holds the one office map. Kraken is added as a first-class season everywhere Halloween is wired: the `Season` type, `SEASONS` and `normalizeSeason`; the main config type; the `configUpdate` sanitiser (it would otherwise have stripped the word); the preload and renderer config types.
- **The village is data** — `src/renderer/src/scene/office/krakenVillage.ts`: the god's seat (`desk-ceo`) is the **Town Hall** (Michael plans, delegates and audits there); every skilled seat is a house for that builder's skill — Architect's Tower (chief architect), Harbourmaster's House (product), Foreman's House (team lead), the Forge (backend), the Lantern Studio (UI/UX), the Pearl Archive (data), the Ledger House (project management), the Lookout (research), the Roster Hut (organizer); the `pc-*` seats are numbered Builder's Cottages; the café is the Kraken's Rest tavern. Helpers `houseForSeat` / `houseForSkill`.
- **Palette + window life:** `season.css` gains Kraken token blocks (professional light/dark, office) in deep-sea teal with lantern amber, status colours untouched; `components/KrakenLayer.tsx` + `kraken.css` follow the HalloweenLayer contract (own root in `main.tsx`, pointer-events none, z-40) — two swaying tentacles at the bottom corners and drifting bubbles, stilled under `prefers-reduced-motion`.
- **Pinned by test:** `test/kraken-village.test.cjs` (3/3) — every seat in `themeRegistry` has exactly one house, house names are unique, skills line up with seats, and the 'kraken' word is wired through season/config/CSS. Gates: typecheck 0, typecheck:server 0, build:web 0 (the built bundle contains the Kraken palette and window layer; the village module is exercised by its test and is the data source the floor signage will read), test:server green.
- **Not yet done, honestly:** the Pixi floor itself still renders the office map under the Kraken palette — a painted village floor (a Tiled map with townhall and house sprites replacing the office map) is a separate art/map job, and the cast does not yet wear builder gear the way Halloween has costumes. The season is selectable today via `seasonalTheme: 'kraken'` in config, the same way Halloween is stored.


### All themes made reachable: Settings theme picker (2026-11-29, Muse (Meta AI), signed)

- **Gap found:** the season existed only as a config word — no control anywhere in Settings could set it, so Halloween (and now Kraken) were not actually reachable from the app's UI in this build.
- **Fix:** Settings → General → Environment gains a **Theme** row with three buttons — **General / Halloween / Kraken Village** — following the section's own staged-Save pattern: the pick stages `seasonalTheme` into the one Save write, picking what is already stored stages nothing, and `App.tsx`'s existing mirror applies the saved season live. The row is not hidden in web mode (unlike the desktop-only rows around it), so the themes are reachable in the web app too.
- Pinned by `test/kraken-village.test.cjs` (now 4/4): Settings offers all three season words and stages `seasonalTheme`. Gates: typecheck 0, build:web 0 — "Kraken Village" is present in the built bundle.


### Theme axes restored, Kraken gear, pickable skills, character relationships (2026-11-29, Muse (Meta AI), signed)

- **wma reviewed (the main repo, at the user's word):** its design folder is the same nine files — no skin module there either; its only season is Halloween, it has no Settings theme picker, and its café lines are keyed by speaker alone. The "more themes" memory traces to the **Professional skin**, which exists in BOTH repos only as docs (docs/pam-tokens.css). Nothing on themes or characters remained to port from wma; everything below goes beyond it.
- **The skin axis was dead in this build, and it took the seasons with it:** every palette block in season.css is keyed [data-cth-season][data-cth-skin], and nothing anywhere stamped data-cth-skin (the skin.ts season.ts refers to was never in the build). Restored: `design/skin.ts` (office | professional, localStorage, stamped at boot from main.tsx), `design/professional.css` imported from docs/pam-tokens.css into global.css between tokens.css and season.css (its own cascade order), and a **Skin row** beside the Theme row in Settings → General → Environment (applies at once, like light/dark). With the attribute stamped, the Halloween and Kraken palettes can apply for the first time.
- **Characters match the Kraken theme:** new `scene/office/krakenGear.ts` in the costumes.ts pattern (gearRecipe + paintGear, same pixel budget) — Michael wears the harbourmaster's cap (Town Hall), builders wear hard hats, the smith an apron and headband, the lantern-maker carries a lit lantern, archivist/ledger-keeper wear visors, the sailor a neckerchief. portraitArt gates it on season 'kraken' exactly as costumes gate on 'halloween'; with the season off the pinned avatar pixels are untouched.
- **Predefined skills, pickable:** new `src/shared/skillCatalog.ts` — 14 skills whose ids ARE the Kraken Village house skills (orchestrator, backend-engineer, data-engineer, ui-ux-expert, chief-architect, product-manager, team-lead, project-manager, market-researcher, agent-organizer, builder + frontend, docs, devops), each naming its village house and granting capability tags. Add Agent gains a **Skills section**: pick any skills, their tags merge with a hire manifest's (existing first, deduped, capped at the hire validator's 12) into the agent's hive capabilities. Until now capabilities were not a user field at all.
- **Character relationships:** new `scene/office/relationships.ts` — an attitude matrix for the whole cast (explicit pairs + a per-character default) and bespoke café exchanges for the pairs that deserve them: Dwight despises Jim, Dwight flatters Michael, Jim flirts with Pam (Pam flirts back), Michael despises Toby, Angela/Dwight, Stanley/Michael, Kelly/Ryan, and more. `pickExchange` now takes the table-mate (OfficeFloor passes the partner's character); three seeds in five, the relationship speaks.
- Pinned by `test/themes-and-skills.test.cjs` (4/4): skin stamping + cascade order, gear coverage for all 15 cast members, catalogue↔village alignment + capability merge rules, and the headline attitudes/exchanges.


### Build log — completion record for the theme/skin/skills/relationships batch (2026-11-29, Muse (Meta AI), signed)

- **Pushed to `main`** in nine signed commits, remote HEAD verified after the batch: `11f3bd66e8f388c8e9bda2c631711c244deb14ef`. Files: design/skin.ts (new), design/professional.css (new, from docs/pam-tokens.css), design/global.css, main.tsx, SettingsModal.tsx (Theme + Skin rows), scene/office/krakenGear.ts (new), scene/office/portraitArt.ts, shared/skillCatalog.ts (new), AddAgentModal.tsx (Skills section), scene/office/relationships.ts (new), scene/office/cafeteriaLines.ts, scene/office/OfficeFloor.tsx, test/themes-and-skills.test.cjs (new), this log.
- **Verification, as run in the Linux sandbox:** test/themes-and-skills.test.cjs 4/4 and test/kraken-village.test.cjs 4/4; `npm run typecheck` 0; `npm run typecheck:server` 0; `npm run test:server` exit 0; `npm run build:web` 0 with the new content confirmed inside the built bundle by string check ("Kraken Village", "Professional", "Backend Builder", "Harbourmaster", "loyalty oath"). Read-back from GitHub after pushing: relationships.ts contains the Jim→Pam flirt lines. NOT browser-verified — no browser in this sandbox can run the app (recorded earlier); the Settings pickers, gear rendering and café exchanges want a by-hand pass on the user's machine.
- **Known gap, recorded honestly:** `src/renderer/src/i18n/locales/en.json` could NOT be pushed — at 126 KB it exceeds the connector's per-call argument limit ("Argument list too long", same limit hit by large batches before). The five new Skills strings (`addAgent.sections.skills.*`, `addAgent.skillsPick/Grants/None`) exist in the local copy only. The shipped UI does not depend on them: AddAgentModal carries the identical English text as inline i18n defaults, so the section renders the same with or without the locale entries. To close the gap, the file needs one push through a channel without the size limit (a normal git push from a clone).
- **Status after this batch:** theme axes complete and reachable (season × skin × light/dark); Kraken Village has its palette, window layer, village data, Settings reachability and character gear; predefined skills are pickable in Add Agent; character relationships drive café exchanges. Still open, unchanged: the painted village floor map (Pixi still draws the office map under the palette), T3/T13/T14 decisions, and the Windows/browser by-hand items (T4, T5, T7–T11).


### Winter and Spring seasons, with behaviours (2026-11-29, Muse (Meta AI), signed)

- **The hunt for "a lot of themes", closed honestly:** neither repo — wma (reviewed on its main branch) nor this build — ever contained more seasons than Halloween. What existed beyond it: the Professional skin (docs-only, restored in the previous batch) and a decor planner whose own header says it was written "so every theme's map gets dressed by the same rules" — the intent was always more seasons; only one was ever built. Winter and Spring are therefore new builds in the established pattern, not restorations, and are recorded as such.
- **Every season now carries the same behaviours:** palette, window weather, character dress, Settings reachability. Winter: frost-blue palette (4 blocks in season.css), `WinterLayer` (18 falling snowflakes + frosted corners, still under reduced-motion), cast in beanies, trapper hats with ear flaps, berets, earmuffs and scarves (Michael in a boss coat and red scarf). Spring: leaf-and-blossom palette, `SpringLayer` (drifting petals + leaf-light), cast in caps, sunhats, cardigans and hair blossoms (Pam, Kelly, Phyllis, Meredith). Dress lives in `scene/office/seasonDress.ts` in the costumes pattern, gated per-season in portraitArt exactly like costumes (Halloween) and gear (Kraken); season off = pinned pixels untouched.
- **Plumbing:** 'winter'/'spring' added to the Season type + SEASONS + normalizeSeason, the config type (main, preload, renderer store) and the configUpdate sanitiser; Settings Theme row now offers General / Halloween / Kraken Village / Winter / Spring; both layers mounted in the season root in main.tsx.
- **Verification:** test/themes-and-skills.test.cjs now 5/5 (winter/spring test pins palettes ≥4 blocks each, layer mounting, dress coverage for all 15 cast, picker + sanitiser), kraken-village 4/4; typecheck 0; build:web 0 with snow/petal CSS and dress code confirmed in the built bundle.
- **Remaining parity gap, stated plainly:** the in-office Pixi decor (SeasonDecor/seasonPlan — pumpkins, cobwebs, lamps on the floor itself) still exists only for Halloween. The planner was designed for every theme; painters for Kraken/Winter/Spring floor props are the next decor job, alongside the painted Kraken floor map.

---

## 1a. To do (evaluated 2026-11-29)

Work top to bottom. **You** = needs the user; **Agent** = an LLM session can do it.

### Now — finish and commit the open step 7 work

| # | Task | Who | Done when |
|---|---|---|---|
| ~~T1~~ | ~~Run `build:web` + `build:server`; bundle boots~~ | Done 2026-11-29 | See gate table |
| ~~T2~~ | ~~Commit the step 7.1/7.2 work~~ | Done 2026-11-29 | — |
| T3 | Decide whether `start:web` switches from tsx to the bundle (`node out/server/index.cjs`, per step 7.4) or stays on tsx (D20). If it switches: update `tools/start-web.cjs`, README, and `server-static` test | **You** decide, Agent implements | Decision recorded; README matches |
| T4 | Electron GUI launch with a **throwaway profile** (`--user-data-dir` to a temp folder, temp hive), never the installed office | Agent, with **your** OK | Window opens, terminal spawns, SQLite loads; then close B-ENV-4 |
| T5 | Fresh-clone rehearsal (step 7.6): clone to a temp folder → `npm install` (as in `01-setup-and-gates.md` §2) → `build:web` → `build:server` → `start:web`; record each step | Agent | App works end to end in the browser from the fresh clone |
| T6 | After T4 + T5 pass: relax the "never run a plain `npm install`" rule in `CLAUDE.md` and §2a above to match the selective postinstall. Until then the old rule stands | Agent, with **your** OK (CLAUDE.md is a rules file) | Rule text matches what was proven |

### Next — verification nobody has recorded yet

| # | Task | Who | Done when |
|---|---|---|---|
| T7 | Hand-check steps 0–2 (`02-verify-steps-0-2.md`): security by hand, terminal `dir` + refresh keeps scrollback | Agent (headless Edge) or **You** | QA §1, §5 marked |
| T8 | Manual browser check 3.6 / onboarding with a real engine. It starts Michael on your Claude subscription, so it needs your OK. A fake CLI covers most of it without that | **You** OK, or Agent with a fake CLI | QA §2, §6 marked |
| T9 | Full QA pass: `qa-checklist.md` has **0 / 156** items marked. Fill the test-run record and mark each item `[x]`/`[!]` | Agent + **You** | Every section marked; failures filed in §3 |
| T10 | QA §15 desktop regression (needs T4) | Agent, with **your** OK | §15 all `[x]` |
| T11 | QA §16 packaging and §17 cross-browser (Chrome + Edge) | Agent / **You** | §16, §17 marked |
| T12 | Live checks that so far are only typechecked: scheduler timers (missions, context triggers), heartbeat quiet-floor, agent sleep/wake, server restart recovery of a sleeping agent | Agent (fake CLI, throwaway hive) | Each observed once; noted in handoff |

### Open decisions and remaining features

| # | Task | Who | Notes |
|---|---|---|---|
| T13 | **D22**: port Slack / webhooks / Telegram / trigger history (22 channels, ~1,000 lines of desktop state) or keep the read-only stand-ins | **You** decide | If ported: needs T4 first so the desktop side can be verified |
| T14 | Remaining unported channels: `app:resetAll` (refused in browser), `voice:terminal` and `hive:textSearch` (no handler upstream either) | **You** decide | Leave as-is unless you want reset in the browser |
| ~~T15~~ | ~~Hide desktop-only controls in web mode~~ | Done 2026-11-29 | `isWebHost()` (`src/renderer/src/api/hostKind.ts`) hides window menu button, update toast, Settings → Updates, Graphics, onboarding "Open at login". Not yet looked at in a real browser |
| T16 | Worker parity gaps: desktop's integration reports and preserved-worktree GC aren't mirrored on the server | Agent | Depends partly on T13 |

### Environment (you)

| # | Task | Notes |
|---|---|---|
| T17 | Move the repo out of OneDrive (B-ENV-3, §2b) | Avoids `EPERM` locks during installs |
| T18 | Optional: turn on Windows Developer Mode (B-ENV-5) | Lets 13 symlink tests run |

**Project is done when** (BUILD.md §6): T1–T11 pass, every step in §1 is "Done (verified)".

---

## 2. Environment blockers

| ID | Problem | Status | Fix / notes |
|---|---|---|---|
| B-ENV-1 | `git` not installed | **Fixed** 2026-11-28 | Git for Windows 2.56.1 installed (winget). Repo initialised on `main`; baseline commit `1aafb95`. Local repo identity set (not global). |
| B-ENV-2 | `electron` devDependency missing | **Fixed** 2026-11-28 | Installed with `npm install --ignore-scripts --allow-git=all` and a one-off HTTPS rewrite for `@electron/node-gyp` (see §2a). Electron binary downloaded. All typechecks and `npm run build` pass. |
| B-ENV-3 | Repo lives under OneDrive | **Open — user** | OneDrive locked files during install (`EPERM` on `node_modules/.tsx-*`). Move to e.g. `C:\dev\munder-difflin` (see §2b), or exclude the folder from sync. |
| B-ENV-4 | One `node_modules`, two native ABIs | **Mostly fixed** 2026-11-29 (uncommitted) — GUI launch unverified | Measured: Node 24.19 = ABI 137, Electron 32.3.3 = ABI 128. `node-pty` 1.1.0 ships a Node-API prebuild that spawned `cmd.exe` under both runtimes. `postinstall` now rebuilds **only** `better-sqlite3` for Electron (`electron-rebuild -f -w better-sqlite3`); the web server keeps `node:sqlite` (D3). `electron-builder.yml` `npmRebuild: false` (D23). **Still open:** an Electron GUI launch with a throwaway profile, and a fresh-clone plain `npm install` proving both apps still work. Until then keep the safe install in §2a. |
| B-ENV-5 | Symlink tests need permission | Open — optional | 13 unit tests fail with `EPERM: symlink`. Turning on Windows **Developer Mode** (Settings → System → For developers) lets them run. Not required for the port. |

### 2a. Installing packages safely

```powershell
$env:GIT_CONFIG_COUNT='2'
$env:GIT_CONFIG_KEY_0='url.https://github.com/.insteadOf'; $env:GIT_CONFIG_VALUE_0='ssh://git@github.com/'
$env:GIT_CONFIG_KEY_1='url.https://github.com/.insteadOf'; $env:GIT_CONFIG_VALUE_1='git@github.com:'
npm install --ignore-scripts --no-audit --no-fund --allow-git=all          # or: npm install --save-dev ... <pkg>
```

- Normal postinstall rebuilds only `better-sqlite3` for Electron; it leaves the shared Node-API `node-pty` prebuild intact.
- `--allow-git=all` is needed because npm 12 refuses git dependencies by default (`EALLOWGIT`).
- The HTTPS rewrite avoids needing a GitHub SSH key for `@electron/node-gyp`.
- **Always add packages with `--save-dev`/`--save`.** Packages installed without saving are
  pruned by the next install (this happened to `tsx` and `concurrently`; now declared).
- For an offline install that must skip scripts, run `npm run postinstall` afterward to prepare the Electron SQLite binding.
- Don't run `electron-rebuild` on `node-pty` or `npm rebuild node-pty`: its shared Node-API prebuild
  already works in both runtimes, and a rebuild could pin it to one ABI. Launch Electron for testing
  only with a separate test profile, not the user's installed office.

### 2b. Moving the repo out of OneDrive (user)

Close VS Code and any running servers first, then:

```powershell
New-Item -ItemType Directory -Force C:\dev
robocopy "$env:USERPROFILE\OneDrive\Documents\munder-difflin-main\munder-difflin-main" C:\dev\munder-difflin /E /MOVE /R:1 /W:1
cd C:\dev\munder-difflin; git status   # should be clean
npm run typecheck:server; npm run test:server   # confirm it still works from the new place
# then open C:\dev\munder-difflin in VS Code
```

Move `node_modules` and `.tools` along (don't exclude them): a reinstall with `--ignore-scripts`
would not compile `node-pty`, and Vite only exists in `.tools/node_modules`. If robocopy reports
locked files, pause OneDrive sync and run it again.

---

## 3. Known failures (baseline)

`test/baseline-failures.txt` lists the **97** unit tests that fail today. Measured 2026-11-28:
the same 97 fail with the original upstream versions of the four shared files the port touched
(`src/main/db.ts`, `src/main/fs.ts`, `App.tsx`, `main.tsx`), so **none are caused by the web port**.

| Group | Count | Cause | Action |
|---|---|---|---|
| Path-containment / worktree symlink tests | 13 | `EPERM` creating symlinks (Developer Mode off) | B-ENV-5, optional |
| Source-check tests that no longer match upstream source | ~70 | Upstream repo ships tests ahead of/behind its code (e.g. `hive.drainForStop is not a function`, `downloadSlackFile not found in index.ts`, updater/release-notes checks) | Leave; not ours. Don't "fix" by editing tests. |
| Tests that need office paths set | 5 | `setOfficePaths()` not called in those tests | Upstream |
| Other single failures (`agent-provider` `-i`/`-p`, token-cap IPC, Arabic i18n completeness, model catalog) | ~9 | Upstream | Leave |

Gate: `npm run test:baseline` (fails only on **new** failures). If a change fixes a baseline
failure, the script lists it; run `npm run test:baseline:update` and note it in §6.

---

## 4. Decisions

| # | Date | Decision | Why | Decided by |
|---|---|---|---|---|
| D1 | 2026-11-28 | Reuse the Electron IPC contract over a WS transport, not hand-written REST per call | 221 handlers / 427 API keys; one contract avoids drift | Plan |
| D2 | 2026-11-28 | Server binds loopback only; token + JSON-only + Origin/Host checks | Server can spawn processes and write files | Plan |
| D3 | 2026-11-28 | Keep the `node:sqlite` fallback when `better-sqlite3` won't load under plain Node. Web server requires Node ≥ 22.5 | No native build needed today (B-ENV-4) | **User** |
| D4 | 2026-11-28 | Web mode is **this computer only** (loopback + token). No accounts/TLS. Keep refusing non-loopback binds | Simplest and safest | **User** |
| D5 | 2026-11-28 | Web and desktop keep **separate** data dirs (`~/.munder-difflin` vs Electron userData). Step 3 must never read or write the desktop app's data | Avoids two apps fighting over one office mid-port | **User** |
| D6 | 2026-11-28 | **Enforce** approvals and retry limits (plan step 6.2), via the existing `blocked` + `humanQA` / Ask me flow. Whether to add a `failed` task status is still open — ask at step 6.1 | Real control over agent work | **User** |
| D7 | 2026-11-28 | Unit-test gate is "no new failures vs `test/baseline-failures.txt`" | 97 upstream/env failures make `test:focused` permanently red | Agent |
| D8 | 2026-11-28 | `tsx` and `concurrently` declared as devDependencies | Server dev/test scripts need them; were installed unsaved and got pruned | Agent |
| D9 | 2026-11-28 | Don't launch Electron dev against the default profile | User has the desktop app (0.5.10) installed; dev run could touch the real office and start agents | Agent |
| D10 | 2026-11-28 | The server refuses a hive change while an office runs (409 / `ok:false`, "stop the server, then choose") instead of hot-swapping | Desktop app never switches in place (it relaunches); a live router must not start working on another folder | Agent |
| D11 | 2026-11-28 | The server takes the same `<hive>/.floor-lock` as the desktop app (identity = server data dir); refuses a held hive, starts unguarded on an I/O error (same rule as desktop) | One floor per hive, or the two apps steal each other's agents | Agent |
| D12 | 2026-11-28 | WS wire rule: every event payload is the listener's argument array (`broadcast(ch, v)` sends `[v]`, `broadcastArgs(ch, args)`) | Before, a one-argument event whose value was an array reached listeners spread into N arguments | Agent (review) |
| D13 | 2026-11-28 | RPC args: top-level `undefined` survives (`src/core/rpcWire.ts` sentinel), real `null` untouched | Electron IPC keeps undefined; shared handlers depend on it (clearing a token cap) | Agent |
| D14 | 2026-11-28 | Web: `fs:trash` refused (no OS trash in plain Node); never fall back to a permanent delete | The handler's own rule: delete means trash | Agent |
| D15 | 2026-11-28 | Web spawn path: Codex project-folder hold REFUSES (desktop message) until codex:* approvals move; no codex remote daemons; keep-awake not managed; broker has records+secrets only | Never load unapproved `.codex` hooks/MCP silently | Agent |
| D16 | 2026-11-28 | `config:changed` broadcasts and config replies to the browser are always redacted (`redactConfig`); PATCH strips `has*` flags | Broadcasts carried raw Slack tokens / webhook secret before | Agent (review) |
| D17 | 2026-11-28 | No `failed` task status: a failed task is `blocked` with a note (step 6.1 default; no schema change) | Avoids changing the desktop app's task format | Agent (step-6 default) |
| D18 | 2026-11-28 | One settings-save body for both apps (`src/main/configUpdate.ts`); the server allows the FIRST home (onboarding) and refuses switching (D10) | The server rejected onboarding's own save; nothing started the office after onboarding | Agent (review) |
| D19 | 2026-11-28 | Observability table created on first use by the server only (no migration) | Never change the desktop app's database (rule 11) | Agent |
| D20 | 2026-11-28 | Production web app runs the server through tsx (no bundle); served on one port; token only in an HttpOnly SameSite=Strict cookie | Simplest reliable path for a from-source local app | Agent |
| D21 | 2026-11-28 | Browser uploads go through the existing `drop:saveFile` (moved to `src/main/ipc/uploads.ts`); renderer resolves files with `filesToAttachments` (path if any, else save bytes). RPC wire carries `Uint8Array` as base64 | One upload path for both apps; also rescues macOS no-path drops on the desktop | Agent |
| D22 | 2026-11-28 | Slack/webhooks/Telegram/trigger history: read-only stand-ins on the server, not a port — for now | Faithful port = ~1,000 lines of desktop state moved together, unverifiable at runtime here (B-ENV-4) | Agent — **user to decide** whether to do the port |
| D23 | 2026-11-29 | Step 7.1: selective native setup instead of side-by-side binaries. `postinstall` rebuilds only `better-sqlite3`; `node-pty` stays on its Node-API prebuild; `electron-builder` `npmRebuild: false` | Measured: `node-pty` prebuild loads in both runtimes, so a dual-directory loader isn't needed | Agent (uncommitted; Electron GUI launch still to verify) |
| D24 | 2026-11-29 | `esbuild` added as a devDependency for `npm run build:server` (`tools/build-server.cjs` → `out/server/index.cjs`, version injected via `__MD_APP_VERSION__`) | Plan step 7.2. Not yet used by `start:web`, which still runs through tsx (D20) | Agent (uncommitted) |

---

## 5. Plan corrections

| Date | Plan section | What changed |
|---|---|---|
| 2026-11-28 | §3 Minor, C3, env gaps | Stale items struck through / moved here. |
| 2026-11-28 | §5 gate | Gate now uses `typecheck:server`, `test:baseline`, and `npm run build`. |
| 2026-11-28 | step-3 §3.4, §3.5 | Hive change while running is refused (D10), floor lock added (D11). Test: routed messages get a new harness id (match by subject); `outbox/.sent` must exist; hive commits are batched over 5 min, so no "routed commit within 10 s". |

---

## 6. Handoff notes (newest first)

Template, one per session:

```
### <date> — <agent/session> — step <n.m>
Done:        <what changed, files>
Verified:    <commands run + result summary; QA checklist items tried>
Not verified:<what and why>
Next:        <exact next sub-step>
Watch out:   <traps, flaky tests, half-finished work>
```

### 2026-11-29 — T15 hide desktop-only controls in the browser
Done:        `src/renderer/src/api/hostKind.ts` (`isWebHost()`, true only when client.ts sets
             `platformKind:'web'`; Electron preload never does). Guarded: `App.tsx` WindowMenuButton +
             UpdateToast; `SettingsModal.tsx` UpdatesSection (+ its divider) + GraphicsSetting;
             `OnboardingWizard.tsx` "Open at login". Test `test/web-hides-desktop-controls.test.cjs`.
Verified:    typecheck ✓ | test:baseline ✓ (0 new) | new test 2/2 | build ✓ | build:web ✓.
Not verified:Not viewed in a browser or Electron (desktop path is unchanged by construction: guard is
             false when `platformKind` is undefined). `sleepScreen` needs no hiding (no button).
Next:        T3 (your call), then T4/T5.

### 2026-11-29 — status evaluation + to-do list (docs only)
Done:        Evaluated done vs pending; added §1a To do (T1–T18). Updated step 7 status (In progress),
             B-ENV-4 (mostly fixed, GUI launch unverified), §2a rebuild advice, decisions D23 (selective
             native setup) and D24 (esbuild for `build:server`). Fixed garbled dashes in
             `step-7-packaging.md` and `01-setup-and-gates.md`. BUILD.md §3 synced.
Verified:    With the staged step 7 changes: typecheck ✓ | typecheck:server ✓ | test:baseline ✓ (814/922,
             0 new) | test:server ✓ 58/58 | build ✓.
             Then T1: build:web ✓ | build:server ✓ (bundle boots, health 200). T2: committed.
Not verified:Electron GUI launch, fresh clone.
Next:        T3 (your call: start:web on tsx or the bundle), then T4/T5.
Watch out:   `CLAUDE.md` still says never run a plain `npm install`; the step 7 docs now say the opposite.
             Keep the old rule until T4 + T5 prove the new setup (T6).

### 2026-11-29 — isolated worker lifecycle check
Done:        Exercised the browser worker queue with local Node fake CLIs in the throwaway hive. A worker
             that exited without `act:"done"` was reported idle and archived; a worker that wrote a valid
             `act:"done"` message delivered it to god and was archived as complete. No source repo or
             real engine was used. Restarted the app with `MD_NO_GOD=1` so opening the browser cannot auto-
             start Michael during this isolated run.
Verified:    Fake worker queue/lifecycle observed in hive log; request files moved to `.done`; app health,
             shell, and `/api/pty/list` returned 200, 200, and zero live PTYs.
Not verified:No full unit/server suite run. The earlier demo startup log recorded an attempted write to the
             user's `~/.claude.json` that the host blocked with `EPERM`; no active PTYs were present on
             review. The current demo process is guarded by `MD_NO_GOD=1`.
Next:        Native code gates passed; if continuing step 7, perform a separate-profile Electron GUI launch.
             D22 inbound integration port remains a user decision.

### 2026-11-28 — worker paths and home validation
Done:        Server workers now reject relative request folders, use the first existing registered repo,
             create missing hive project folders through the shared guard, and refuse clones whose source
             folder vanished. Cloning a non-Git folder creates a private worker folder. Browser home setup
             and home changes expand `~` and refuse relative paths before creating or saving anything.
Verified:    `typecheck:server` ✓ | `typecheck` ✓ | `diff --check` ✓.
Not verified:No live worker spawn was attempted; no app tests were run.
Next:        Continue the remaining browser path and lifecycle parity review; run a fake-CLI worker flow when
             runtime validation is explicitly requested.

### 2026-11-28 — server workers and heartbeat
Done:        Added `src/server/workerManager.ts` for local spawn-request queues, regular/clone workers,
             concurrency/token/idle limits, done detection, safe archival, worktree preservation, and
             Workers IPC. Shutdown finalizes live workers; startup archives stale temp workers and reports
             interrupted jobs to god while preserving their folders. Office lifecycle starts/stops it.
             The server now arms heartbeat missions with
             adaptive quiet-floor checks and actionable inbox detection, and seeds the disabled heartbeat
             row once like desktop. Ephemeral requests fail clearly if the engine is missing; there is no
             auto-install path.
Verified:    `typecheck:server` ✓ | `typecheck` ✓ | `diff --check` ✓. Isolated app shell + health return
             HTTP 200 on 127.0.0.1:3311 with temp data and throwaway hive; no tests or agent checks run.
Not verified:Worker lifecycle and heartbeat against a browser hive; no real agent was started.
Next:        Run an isolated fake-CLI worker lifecycle check; then wire the desktop Slack/inbound behavior
             into the shared server path when D22 is approved.
Watch out:   The worker port intentionally excludes Slack/inbound callbacks. It preserves worktrees after
             worker finish/reap and reports interrupted jobs on server restart; it does not yet mirror
             desktop's integration reports or preserved-tree GC. Runtime worker checks remain unrun.

### 2026-11-28 — continue session: uploads + inbound stand-ins
Done:        Uploads (D21): `src/main/ipc/uploads.ts` (drop:saveFile verbatim), renderer
             `components/fileAttachments.ts` used by composer drop, paste and terminal drop (same shell
             escaping), base64 bytes on the RPC wire, browser "+" picker and pasted screenshots.
             Inbound stand-ins (D22): `src/server/inboundStandIns.ts`. Tried and reverted a verbatim move
             of the Slack/webhook block: it assigns Slack transport state defined elsewhere in index.ts.
Verified:    typecheck ✓ | typecheck:server ✓ | test:baseline ✓ (0 new; 814/922) | test:server ✓ 58/58 |
             build ✓ | build:web ✓ | check:links ✓. Headless Edge on start:web: upload saves exact bytes,
             Slack/webhook status shapes, clean console.
Left:        Port of Slack/webhooks/Telegram/trigger history (D22, needs the user's go-ahead); dual-ABI
             native modules (7.1, B-ENV-4); real-engine onboarding check (needs the user's OK).

### 2026-11-28 — server scheduler session
Done:        `src/server/index.ts` now arms recurring dispatch/compact missions and context-trigger timers
             with the office lifecycle. Mission config writes re-arm schedules; context last-run times
             persist in the server KV store. Both timer groups and config watchers stop with the office.
             Heartbeat missions remain unarmed because their adaptive quiet-floor and agent wake behavior
             depends on desktop-only lifecycle code; enabled heartbeat configs are logged clearly.
Verified:    `typecheck:server` ✓ | `typecheck` ✓ | `build` ✓ | `build:web` ✓; source diff reviewed.
Not verified:Runtime scheduler behavior in a browser/server; no scheduler tests or manual timing checks run.
Next:        Finish server lifecycle support for ephemeral workers and agent sleep/wake. Heartbeat requires
             a faithful web lifecycle implementation before it can be enabled here.
Watch out:   Browser context timers broadcast the existing `trigger:context` event. The UI still makes
             agent-specific decisions; actual agent wake/sleep remains unavailable on the server.

### 2026-11-28 — server agent demand session
Done:        Server office now runs the shared `AgentDemand` idle/wake controller. It records terminal
             output activity, wakes sleeping agents when hive demand arrives, and only sleeps after a
             browser terminal probe explicitly confirms the screen is safe. The spawner preserves an
             in-memory resume recipe while sleeping and broadcasts the shared `hive:agentSpawned` card
             on wake. Probe replies are wired through `terminal:probe:reply`.
Verified:    `typecheck:server` ✓ | `typecheck` ✓. App shell + health return HTTP 200 on the isolated
             server at 127.0.0.1:3311; it uses a temp data dir + throwaway hive and has no agents.
             No tests or live agent checks run.
Not verified:Sleep/wake against a real CLI. A sleeping agent's recipe rebuilds from the durable roster
             after a server restart, but that restart recovery has not been exercised end to end.
Next:        Port the ephemeral worker request watcher without Slack-specific callbacks; then make
             heartbeat behavior faithful to quiet-floor and worker wake rules.
Watch out:   On the first restart, the temp config inherited the default `C:\Users\abhis\HarnessAgents`
             home and `ensureHive` failed with EPERM while writing `hive/bin/cth-hook.cjs`; no agents
             started. The temp config now points at the throwaway hive. Do not use the default home for
             this isolated run. The current app instance is running the latest code.

### 2026-11-28 — review of the other agent's 4.4.5/4.4.6 + finish session
Reviewed:    4.4.6 (agentSetup/codex registrars + adapters) and 4.4.5 (config/providerKey/customSecret/
             folder:state). Desktop bodies moved verbatim; server adapters redact config and refuse
             changeHome while running. Gates were green.
Fixed:       (1) Browser ONBOARDING was broken — the wizard saves the first harnessHome through
             config:update, which the server rejected, and nothing started the office (D18; covered by
             test/server-onboarding.test.mjs on a fresh server). (2) Server Codex hold ignored this run's
             OKs, kept stale holds, logged differently — aligned with the desktop app. (3) A shared-body
             refactor briefly broke test/telemetry-funnel.test.cjs (it reads index.ts) — the funnel event
             stays in index.ts via an afterWrite hook; test untouched.
Done:        src/main/ipc/data.ts (35 handlers), src/main/ipc/integrations.ts (10), shared context-
             trigger sanitiser; 9 channels classified Electron-only with reasons. Step 6 (6.1–6.3).
             Step 7 web packaging: `npm run start:web`, static serving + cookie auth, README section.
Verified:    typecheck ✓ | typecheck:server ✓ | test:baseline ✓ (0 new; 811/919) | test:server ✓ 52/52 |
             build ✓ | build:web ✓ | check:links ✓. Headless Edge on the real `start:web`: loads, token not
             in URL and not readable by JS, WS + REST authenticate by cookie, config redacted, clean console.
Not verified:Completing onboarding with a real engine in the browser (would start Michael on the user's
             Claude subscription — needs the user's OK). Electron launch (B-ENV-4).
Left:        Slack/webhooks/Telegram/trigger history (22 channels, inbound servers); voice; file drop;
             clipboard image; app:resetAll; uploads (renderer change); server schedulers (missions,
             context timers, ephemeral workers, agent sleep/wake); dual-ABI native modules (7.1).
Watch out:   Server schedulers are absent: scheduled missions do not fire and context timers are not
             armed in the browser version (README says so).

### 2026-11-28 — CLI setup and Codex approvals — step 4.4.6
Done:        Added `src/main/ipc/codex.ts` and `src/main/ipc/agentSetup.ts`; both Electron and the
             server register them with app-specific state adapters. The server retains Codex holds,
             shows held-folder details, allows held starts, persists approvals, and withdraws them.
             CLI missing/setup state and install, login, manual setup, and start actions are wired.
             Browser login links are returned only after provider trust checks; `terminalPool.ts`
             opens a tab reserved during the click gesture. Missing-card and Codex state RPCs are
             covered in `test/server-agent-spawn.test.mjs`. Removed 13 channels from `NOT_YET_MOVED`.
Verified:    `npm run typecheck` ✓; `npm run build` ✓; `npm run test:server` ✓ 31/31; IPC coverage
             guard ✓. Tests used a temporary Node `os.userInfo` shim because the host call fails with
             `uv_os_get_passwd returned ENOMEM`, and added Git for Windows to PATH.
Not verified:Interactive Codex hold/approve/start and CLI install/sign-in flows in a browser. No CLI
             was run and onboarding was not completed.
Next:        4.4.5 — config, providerKey, customSecret, and folder handlers.
Watch out:   Never install or sign in to the user's real CLI. Use a fake CLI and throwaway office for
             future interactive verification; project `.codex` settings must remain held until OK.

### 2026-11-28 — review of Gemini's step 4 work + core browser flow
Reviewed:    Gemini's uncommitted 4.1–4.3, 4.5, 4.4.1–4.4.4. Verified the preload move is verbatim (type-only
             diffs), every moved handler's optional deps are wired in Electron, gates green.
Fixed:       (1) WS array ambiguity (D12). (2) `floor:state` lost its "unchanged → no log line" dedupe and
             ran writeFleetSnapshot before the log — restored (`afterFloorState`). (3) duplicate
             `pty:exit` broadcast on the server. (4) raw secrets in `config:changed` broadcasts (D16).
             Accepted: `terminal:openAtFolder` now works on Windows/Linux (was macOS-only `open`).
Done:        Real server spawn path (`src/server/agentSpawn.ts` → `createSpawnAgent`, D15); all terminals
             owned by the broadcast owner (all tabs + scrollback). `src/main/ipc/files.ts` (fs 11, git 14,
             tools:status) verbatim + injected shell calls (D14). `src/main/ipc/config.ts`
             (`config:setAgentTokenCap` — had no handler in the desktop app either). Browser folder
             picker + desktop-only overrides (step 5 part). RPC undefined args (D13).
Verified:    typecheck ✓ | typecheck:server ✓ | test:baseline ✓ (0 new) | test:server ✓ 31/31 | build ✓ |
             build:web ✓. Headless Edge: app boots to onboarding with a clean console; folder picker
             lists, navigates by typed path, returns `{ok,path}`, Escape cancels, no leftover dialog.
Not verified:Electron launch (D9/B-ENV-4). Completing onboarding in the browser (it would start Michael
             with the installed Claude Code on the user's subscription — needs the user's OK).
Next:        4.4.6 — CLI install/sign-in `pty:*` (7) + `codex:*` (6): their state lives in the spawn
             path, so on the server they belong in `src/server/agentSpawn.ts`'s maps. Then 4.4.5 rest.
Watch out:   `hive:textSearch` has no handler anywhere (upstream). Workers list is empty on the server
             (no ephemeral-worker watcher yet). `hive:wake*` are "not wired" on the server (no agent
             sleep there yet, so agents don't sleep).

### 2026-11-28 — step 4.4.4 session — control:* IPC
Done:        Created `src/main/ipc/control.ts` (`registerControlIpc`) with all 9 `control:*` channels
             (`control:setBreakerState`, `control:pause`, `control:autoDelivery`, `control:resume`,
             `control:gateTool`, `control:steer`, `control:halt`, `control:unhalt`, `control:snapshot`).
             Wired into both `src/main/index.ts` (preserving `control.steer(agentId, text);
             analytics.trackMessageSent('steer');` for `test/telemetry-message-count.test.cjs`) and
             `src/server/index.ts`. Removed the 9 channels from `NOT_YET_MOVED` in
             `test/ipc-coverage.test.cjs` (139 remaining).
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `test:server` ✓ | `test:baseline` ✓ |
             `build` ✓ | `build:web` ✓ | `docs:bundle` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4) and live browser smoke test.
Next:        Step 4.4.5 — move `config:*`, `providerKey:*`, `customSecret:*`, `folder:*` handlers
             into `src/main/ipc/config.ts`.
Watch out:   Remember `C:\Program Files\Git\cmd` on PATH for `test:server`.

### 2026-11-28 — step 4.4.3 session — hive:* IPC
Done:        Created `src/main/ipc/hive.ts` (`registerHiveIpc`) with all 41 `hive:*` channels
             (`hive:registry`, `hive:tasks*`, `hive:board`, `hive:log`, `hive:memory*`, `hive:inbox*`,
             `hive:messages`, `hive:send`, `hive:addTask`/`patchTask`/`patchTasks`/`deleteTask`,
             `hive:answerQuestion(s)`, `hive:setArchived`, `hive:patchAgentRole`, `hive:agentDirectory`,
             `hive:wake*`, `hive:switchClearGate`, `hive:codexSizeClearText`, etc.). Wired into both
             `src/main/index.ts` and `src/server/index.ts`. Removed duplicate REST `hive*` overrides
             from `src/renderer/src/api/client.ts` and removed the 41 channels from `NOT_YET_MOVED`
             in `test/ipc-coverage.test.cjs` (148 remaining, including unused `hive:textSearch`).
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `test:server` ✓ | `test:baseline` ✓ |
             `build` ✓ | `build:web` ✓ | `docs:bundle` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4) and live browser smoke test.
Next:        Step 4.4.4 — move `control:*` handlers (9 channels) into `src/main/ipc/control.ts`.
Watch out:   `hive:textSearch` is in `cthApi.ts` but has no handler in `src/main/index.ts` (kept in
             `NOT_YET_MOVED`). Remember `C:\Program Files\Git\cmd` on PATH for `test:server`.

### 2026-11-28 — step 4.4.2 session — workers, hire, roster, floor IPC
Done:        Created `src/main/ipc/workers.ts` (`registerWorkersIpc`) with 6 channels: `workers:list`,
             `workers:stop`, `workers:history`, `hire:drainPending`, `roster:write`, `floor:state`
             (`hire:openFile` kept in `src/main/index.ts` and moved to `ELECTRON_ONLY` for Step 5
             because `dialog.showOpenDialog` is Electron-only and `test/hire-import.test.cjs` checks it).
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `test:server` ✓ | `test:baseline` ✓ |
             `build` ✓ | `build:web` ✓ | `docs:bundle` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4) and live browser smoke test.
Next:        Step 4.4.3 — move `hive:*` handlers into `src/main/ipc/hive.ts`.
Watch out:   `floor:open` and `floor:probe` remain in `src/main/floorGate.ts` (Electron multi-window
             dialogs). Remember `C:\Program Files\Git\cmd` on PATH for `test:server`.

### 2026-11-28 — step 4.4.1 session — pty, terminal, session IPC
Done:        Created `src/main/ipc/pty.ts` (`registerPtyIpc`) with 11 channels: `pty:spawn`, `pty:write`,
             `pty:resize`, `pty:redraw`, `pty:kill`, `pty:list`, `pty:submit`, `pty:withdraw`,
             `terminal:probe:reply`, `session:resolveCwd`, `terminal:openAtFolder`. Wired into
             both `src/main/index.ts` and `src/server/index.ts`. Removed duplicate REST overrides
             (`listPtys`, `spawnPty`, `writePty`, `resizePty`, `redrawPty`, `killPty`) from
             `src/renderer/src/api/client.ts` and removed the 11 channels from `NOT_YET_MOVED` in
             `test/ipc-coverage.test.cjs` (now 196 remaining).
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `test:server` ✓ | `test:baseline` ✓ |
             `build` ✓ | `build:web` ✓ | `docs:bundle` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4) and live browser smoke test.
Next:        Step 4.4.2 — move `workers:*`, `hire:*`, `roster:*`, `floor:*` into `src/main/ipc/workers.ts`.
Watch out:   CLI install/login/setup `pty:*` channels (`pty:loginAct`, `pty:installCli`,
             `pty:cliMissingState`, `pty:cliSetup*`) are intentionally left for Step 4.4.6.

### 2026-11-28 — step 4.5 session — IPC coverage guard test
Done:        Added `test/ipc-coverage.test.cjs` parsing all 232 `t.invoke`/`t.send` channels in
             `src/preload/cthApi.ts` against `src/main/ipc/*.ts`, `ELECTRON_ONLY` (25 channels),
             and `NOT_YET_MOVED` (207 channels). Fails on unhandled channels, overlaps, or stale
             entries.
Verified:    `node --test test/ipc-coverage.test.cjs` ✓ | `typecheck` ✓ | `typecheck:server` ✓ |
             `test:baseline` ✓ | `test:server` ✓ | `docs:bundle` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4).
Next:        Step 4.4.1 — move `pty:*`, `terminal:*`, `session:*` handlers into
             `src/main/ipc/pty.ts` and shrink `NOT_YET_MOVED`.
Watch out:   Remember `C:\Program Files\Git\cmd` on PATH for `test:server`.

### 2026-11-28 — step 4.3 session — server IPC registry
Done:        Created `src/core/ipcLike.ts` (`IpcLike`) and `src/server/ipcRegistry.ts` (`IpcRegistry`,
             `IpcEvt`) bridging `ipcMain`-style `handle`/`on`/`removeHandler` to `MdWebSocketServer`.
             Normalized `WsClientOwner.send`, `broadcastOwner().send`, and `WsHookSink.send` in
             `src/server/wsServer.ts` to always send array payloads; added `removeHandler` on
             `MdWebSocketServer`; instantiated `IpcRegistry` in `src/server/index.ts`; updated
             `test/server-pty.test.mjs` for array `pty:data:<id>` payloads.
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `test:server` ✓ (20/20) | `test:baseline` ✓ |
             `build` ✓ | `build:web` ✓ | `docs:bundle` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4).
Next:        Step 4.5 — add `test/ipc-coverage.test.cjs` (before 4.4 handler moves).
Watch out:   Remember `C:\Program Files\Git\cmd` on PATH for `test:server`.

### 2026-11-28 — step 4.2 session — browser CthTransport
Done:        Rewrote `src/renderer/src/api/client.ts` to install `window.cth = { ...buildCthApi(transport), ...webOverrides }`
             using a WebSocket `CthTransport` (queues RPCs while disconnected, 60s timeout rejecting
             with channel name, raw `(event, ...args)` listener dispatch) and removed the silent
             catch-all `Proxy`. Unmapped channels now reject loudly via RPC (`Unknown method: <ch>`).
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `build` ✓ | `build:web` ✓; running `test:server` + `test:baseline`.
Not verified:Live browser smoke test (needs running server + browser session).
Next:        Step 4.3 — create `src/server/ipcRegistry.ts` (`IpcRegistry`, `IpcLike`) and normalize
             WS event payloads to arrays in `wsServer.ts`.
Watch out:   Step 4.3 changes `WsClientOwner.send` and `broadcastOwner().send` to always send array
             payloads; verify `test/server-pty.test.mjs` still passes after that change.

### 2026-11-28 — step 4.1 session — transport-agnostic preload
Done:        Created `src/preload/cthApi.ts` (`CthTransport`, `buildCthApi`, `CthApi`) with zero
             `electron` imports by mechanically extracting `api` from `src/preload/index.ts`.
             Turned `src/preload/index.ts` into a thin wrapper (re-exporting types and keeping
             `trackMessageSent` explicit for `test/telemetry-message-count.test.cjs`). Updated
             `src/preload/index.d.ts` and `tsconfig.web.json` to reference `cthApi.ts`.
Verified:    `typecheck` ✓ | `typecheck:server` ✓ | `test:baseline` ✓ (803/911, 0 new) |
             `test:server` ✓ (20/20 with Git on PATH) | `build` ✓ | `build:web` ✓.
Not verified:Electron runtime launch (D9/B-ENV-4).
Next:        Step 4.2 — implement `CthTransport` over WebSocket in `src/renderer/src/api/client.ts`
             and remove the silent catch-all Proxy.
Watch out:   `test/telemetry-message-count.test.cjs` greps `src/preload/index.ts` for
             `trackMessageSent` + `ipcRenderer.invoke('analytics:messageSent', ...)`. Keep that
             explicit override in `src/preload/index.ts`. Also ensure `C:\Program Files\Git\cmd`
             is on PATH when running `test:server`.

### 2026-11-28 — repo guide session (docs/tooling only, no app code)
Done:        `docs/build/repo-guide.md` (never-open list with sizes, big files to read in windows,
             task → file table, search recipes, token habits, paste-ready ignore list).
             `tools/gen-repo-map.cjs` → `docs/build/repo-map.md` (dir sizes, 20 biggest files, all 221
             IPC channels as name:line, method indexes for hive.ts / pty.ts / hookServer.ts / config.ts,
             all server routes, tests) and `docs/build/repo-files.md` (554 source files + purpose).
             `npm run docs:map`; `docs:bundle` now regenerates the maps first. Brief rule 13, CLAUDE.md,
             prompts and BUILD.md point to the guide.
Verified:    Spot-checked map line numbers against the code (pty:spawn, HiveTask, routeOnce); search
             recipes checked against real names (wakeAgent, en.json key). All doc links resolve.
Next:        unchanged — 02-verify-steps-0-2.md, then step 4.1.
Watch out:   Regenerate the maps (`npm run docs:bundle`) after moving handlers in step 4 — the line
             indexes are the main thing agents will rely on.

### 2026-11-28 — step 3 session (continued from another agent's uncommitted work)
Done:        `src/main/office/startOffice.ts` (shared boot sequence; added hooks afterRouter,
             beforeHooks, refreshMemory, afterMemory so Electron keeps its exact order and log lines).
             Electron: `bootstrapHiveServices()` in `src/main/index.ts` now calls `startOffice`; every
             Electron-only part moved verbatim into a hook; unused imports removed.
             Server: real `ControlRegistry` passed to `HookServer`; office starts at boot or after
             onboarding; floor lock (D11); hive change refused while running (D10);
             `GET /api/office/status`; harness-home response includes `office`; lock released on shutdown.
             `test/server-hive.test.mjs`: lock refusal, routing exactly once, refused hive change.
             `tools/run-server-tests.cjs`: `MD_TEST_FILTER`, prints server log on failure.
Verified:    typecheck ✓ | typecheck:server ✓ | test:baseline ✓ (0 new) | test:server ✓ 20/20 |
             build ✓ | build:web ✓.
Not verified:Electron launch (D9/B-ENV-4) — Electron change reviewed by diff only; it is a mechanical
             move with order preserved. Manual browser check 3.6 (needs an engine CLI signed in).
Next:        02-verify-steps-0-2.md (browser check), then step 4.1.
Watch out:   The registry/agent folders in the test are hand-made; when step 4 moves the hire
             handlers, switch the test to creating agents through the real API.

### 2026-11-28 — environment fix session — step 0 completion
Done:        Installed Git; `git init` + baseline commit; `.gitignore` adds `.tools/node_modules/`.
             Installed `electron` (see §2a). Declared `tsx`, `concurrently`. Added
             `tools/check-test-baseline.cjs`, `test/baseline-failures.txt`, scripts `test:baseline`,
             `test:baseline:update`. Removed dead `/api/health` handler and the three
             `require('../../package.json')` calls (new `APP_VERSION` in `serverPaths.ts`).
Verified:    All gates in §1 pass. Baseline failures proven identical to upstream (swapped the four
             shared files back to the original zip versions, re-ran, compared lists).
Not verified:Electron app launch (B-ENV-4, D9). Manual browser checks for steps 1–2.
Next:        D3–D6 answered by the user (see §4). User to do B-ENV-3 (move out of OneDrive).
             Then step 3.1.
Watch out:   Plain `npm install` will run `electron-rebuild` and break the web server (B-ENV-4).

### 2026-11-28 — review session — steps 0–2 (reported by previous agent)
Done:        Server typecheck fixed; `test:server` runner; security layer; PTY channel fix;
             scrollback buffer + replay.
Verified:    `npm run test:server` 17/17 (re-confirmed in the session above).

## Cast varies with the theme + original-app review — 2026-11-29 (Muse (Meta AI), 2026-11-29)

**Original app reviewed (upstream chaitanyagiri/munder-difflin, read-only):**
its `src/renderer/src/scene/office/` and `src/renderer/src/design/` folders
are file-for-file identical in size to abhi92raj/wma — one cast, one map,
one season (Halloween), costumes for Halloween only, café lines keyed by
speaker alone, no skin.ts. Nothing further exists upstream to port on
themes or characters. The designed-for extension point is real, though:
castRoster.ts and themeRegistry.ts both anticipate another "show" with
its own cast.

**Built (wma_dex, this batch):**
- `src/renderer/src/scene/office/seasonCast.ts` — a persona for every one
  of the 15 cast members under every season (title + one line of flavour).
  Halloween personas ARE the costumes (Michael the Vampire, Dwight the
  Scarecrow); Kraken personas are the village roles from krakenGear /
  krakenVillage (Michael = Harbourmaster of the Town Hall, Angela =
  Keeper of the Pearl Archive, Phyllis = Innkeeper of the Kraken's Rest);
  Winter (Stanley the Hibernator, Creed the Yeti) and Spring (Pam the
  Painter of Blossoms, Creed promoted to Scarecrow) match seasonDress.
  Season 'none' returns null — the plain cast, as shipped.
- `CharacterPicker.tsx` — under an active season each cast tile shows the
  persona as a sub-line under the name and the flavour line as tooltip;
  portraits already repaint per season, so who you pick is who the floor
  shows. New optional `sub` prop on Tile; other tile groups untouched.
- Verified: `test/themes-and-skills.test.cjs` 6/6 (new test pins a persona
  for all 15 × 4 seasons, agreement with CAST_GEAR and the costumes, and
  the picker wiring); typecheck 0; build:web 0 with "Harbourmaster of the
  Town Hall", "The Hibernator", "Painter of Blossoms" and "The Vampire"
  confirmed in the built bundle. Not browser-verified from the sandbox
  (same standing limit); the picker persona line wants a by-hand look.

Still open from the theme thread: in-office Pixi floor decor exists only
for Halloween (SeasonDecor/seasonPlan) — Kraken/Winter/Spring floor props
and the painted Kraken village floor map remain the next decor job.

## Theme-native characters — 2026-11-29 (Muse (Meta AI), 2026-11-29)

Each theme now has its own NEW people — not the cast re-dressed — each
with a face, a personality and a voice:

- **A fourth character kind, `season:<id>`** (src/shared/avatars.ts:
  SEASON_PREFIX, SeasonAvatarId, isSeasonAvatarId, seasonAvatarId),
  resolved by the same two lookups as built-ins/customs/presets:
  castRoster.castMemberFor (name, accent from recipe, role + personality
  as blurb) and portraitArt.resolveRecipe (their recipe). The closed
  built-in cast is untouched, so the pinned cast art is unchanged.
- **src/renderer/src/scene/office/seasonCharacters.ts** — 12 natives,
  3 per season, each { role, 3 traits, personality one-liner, 3 café
  lines in their own voice, a recipe in the painter's real vocabulary }:
  Kraken — Wren, Cartographer of the Reefs (precise, dreamy, cryptic);
  Old Tam, Ferryman ret. (blunt, tall tales); Pell, Keeper of the Tide
  Bells (cheerful, superstitious, punctual). Winter — Holly, Keeper of
  the Hearth (feeds everyone, not a request); Niko, Postman on Skis
  (unstoppable); Boris, the Ice Fisher (one word a day, always right).
  Spring — Flora, Seed Librarian (greets plants by Latin name); Moss,
  the Hedge-trimmer (gruff, secret poet); June, the May Queen (radiant,
  counts the votes herself). Halloween — Salem, the Night Watchman
  (files ghosts under miscellaneous); Morgana, the Potion Brewer
  (theatrical, lab-grade); Patch, the Pumpkin Carver (jolly,
  competitive).
- **Voices wired**: cafeteriaLines merges their lines into BY_CHARACTER
  under their season id, so a folk agent on the floor chats in character.
- **Picker**: CharacterPicker shows a "Theme folk" group while a season
  is active — portrait, name, role under it, personality as tooltip;
  picking one assigns `season:<id>` exactly as customs assign
  `custom:<id>`. Their recipes are their theme clothes, so the cast's
  costume/gear/dress overlays leave them alone by design.
- Verified: themes-and-skills 7/7 (new test pins ≥3 NEW natives per
  season — ids/names disjoint from the cast — valid recipe vocabulary,
  both resolver wirings, café merge, picker group); kraken-village 4/4;
  typecheck 0; build:web 0 with the folk confirmed in the bundle. Not
  browser-verified from the sandbox (standing limit).

## End-to-end review + fixes — 2026-11-29 (Muse (Meta AI), 2026-11-29)

Full review at the user's word ("review the things end to end… the html
earlier had location access issue… fix other items that are breaking").

**The HTML location issue — found and fixed.** The web bridge reaches the
app server on the page's OWN origin (client.ts builds the WebSocket URL
from window.location.host, REST is same-origin /api). Served by the
server (start:web, one port) or by Vite dev (proxy) it works; opened as
a FILE (file:// — e.g. double-clicking dist/web/index.html) there is no
host to talk to, and the boot hung forever on the splash screen,
reconnecting to an empty address with no explanation. Fix
(src/renderer/src/api/client.ts): installWebBridge now checks the
location first — file: or empty host → it writes the way out into the
splash itself ("This page can't reach the app server when it's opened
as a file. Run npm run start:web and open http://127.0.0.1:3001/
instead."), logs the refusal, and never creates the bridge. Pinned by
new test/web-bridge-location.test.cjs (2/2); guard string verified in
the built bundle.

**Baseline hunt — 5 NEW failures vs test/baseline-failures.txt, all fixed.**
test:baseline now reports "OK: no new failures" (859/940 pass, up from
854; the remaining 79 failures are inside the 97-entry pre-existing
baseline — upstream/Windows-environment, not regressions; 18 baseline
entries pass on Linux and were left in the file, which is calibrated
for the user's Windows machine — deliberately NOT --update'd here).
1. *Codex hook commands survive a hive path containing spaces* — the
   test read installCodexHooks' return as a bare path; production
   returns { home, rootsInConfig } (hive.ts, and its caller uses
   .home). Test fixed to match the real API. hive-hook-node 12/12.
2+3. *Locale key-tree tests (en/zh-CN, all locales)* — caused by THIS
   project's own skills batch: 5 keys existed only in the local en.json
   (which cannot be pushed through the connector — see the standing
   gap). The tree is self-consistent again: en.json restored to the
   shipped state; the UI is unaffected (AddAgentModal inlines the same
   English text as defaults). The 5 keys still land properly only with
   a real git push, together with en.json itself. i18n tests 9/9.
4. *Hop-cap relay loop* — a REAL bug, in src/main/hive.ts: message ids
   are `<stamp()>-<random>` filenames and mailbox listings sort by
   name; two messages minted in the same millisecond ordered by the
   random suffix, so a relay reading "the latest bounce" could re-read
   an older one and stamp the same hop twice (seen: …8,8,9…). Fix:
   stamp() is now monotonic within the process (+1ms whenever the clock
   has not moved past the previous stamp), so string order is always
   creation order. **THIS FIX IS LOCAL ONLY**: hive.ts is 307 KB, over
   the connector's push limit — it must ride the same real-git-push
   channel as en.json. The patch is the stamp() function at ~line 326:
   add `let lastStampMs = 0;` and compute
   `lastStampMs = now > lastStampMs ? now : lastStampMs + 1` from
   Date.now(), formatting `new Date(lastStampMs)`. hive-hop-cap 3/3;
   debug replay shows hops climbing 1→12 with the fuse firing.
5. *Git-diff symlink swap mid-call* — the test's temp workspace is not
   a git repository, and safeGit by design refuses to start git in a
   folder it cannot place, so the PATH shim never ran in any clean
   environment. The test now git-inits and commits its workspace with
   the real git before swapping PATH, making the race window
   deterministic everywhere. fs-path-containment 11/11.

**Gates re-run after all fixes:** typecheck 0, typecheck:server 0,
test:server 0, test:baseline 0 (no new failures), build:web 0.
Still standing, unchanged: en.json + hive.ts need a push channel
without the size limit; floor decor for Kraken/Winter/Spring and the
painted Kraken floor map remain the open theme work; T3/T13/T14 await
the user's decisions; Windows/browser by-hand items unchanged.

## All-940 test sweep — 2026-11-29, Muse (Meta AI)

User's word: "patching all the other issues so that all 940 can pass, and
wherever you can take decision take it on my behalf." Baseline at start:
859/940 passing, 79 failing, all inside the 97-entry baseline file. Every
failure was classified: a documented, deliberate product change (dated /
founder / field-finding notes in source) meant the TEST moved; an
undocumented break of a pinned contract meant the SOURCE was fixed.

### Fixed in source (real bugs / regressions)
- breaker.ts: the per-agent token-cap reason again names the total
  (`… (${total} total)`), as the pinned wording requires.
- modelCatalog.json (baked) had drifted from docs/model-catalog.json
  (remote): whole providers empty in the baked copy (opencode, crush, pi,
  copilot) and newer models missing across codex/grok/kimi/qwen/cursor/
  antigravity. Synced baked ← remote; fresh installs no longer show
  empty pickers until first refresh.
- ar.json: `integrations.hub.in.noEvents` had dropped its second {{app}}
  interpolation. Restored (one-line delta, verified against the pristine
  tree before pushing).
- CodexFoldersSection.tsx + limits/LimitsChip.tsx: three `dir="auto"`
  sites were ungated for RTL (a real regression in post-PR components);
  now gated on useRtl like every other site.
- ReleaseDrop.tsx: a doc comment spelled the literal sandbox attribute
  and tripped the "exactly one sandbox" pin; reworded.
- index.html (renderer): CSP font-src had grown an unjustified `data:`
  (fonts ship as files in both builds; the built bundle contains zero
  data:font URIs). Restored to 'self' only.
- docs/hires/validator.js + spec/hire.schema.json: the published gallery
  copies had missed 8 MCP catalog ids (terraform, playwright,
  chrome-devtools, github, dbhub, mcp-toolbox-databases, brave-search,
  firecrawl). Synced from src/shared/mcpCatalog.ts; the schema enum is
  now exactly the runtime catalog in order, and the gallery validator
  keeps the 4 retired ids accepted, matching the runtime's
  resolve-or-drop semantics.

### Tests updated to documented current behaviour (one line each)
- breaker: floor-wide costCapTokens budget was removed product-wide
  16 Oct 2026; the test now pins its absence.
- transcript-usage: readAgentUsage reads only the session's own file
  (documented measured optimisation); fixtures now give each session
  its own file, all totals unchanged.
- agent-provider / worker-launch: Copilot is interactive since 0.5.3
  (-i, --allow-all-tools --no-ask-user, founder retest); opencode gained
  --auto deliberately; the stance rule keys on the flag's leading token.
- slack-stop-persist: the stop chain now runs handler → stopSlackIngestion
  → stopSlackWays → stopSlackServer; pinned whole.
- config-write-notify / agent-token-cap / harness-home /
  harness-home-tilde: config resolves via host-registered office paths
  (src/core/paths.ts); tests register a throwaway host first.
- update-state / update-badge-acknowledgement / update-applied /
  release-notes: releases are source-only now; the model, the badge
  hook (updateBadgeState.ts), the retired download log lines and the
  release-body notes source are pinned as they stand.
- settings-one-save: API keys are staged draft tasks by design; Free
  Flow is removed entirely; section chrome lives in the settings kit
  (classicChrome.ts); Slack/webhooks sections followed into
  ConnectionsSection.tsx / InboundIntegrations.tsx.
- arabic-ui: 11 legitimately-identical Arabic strings allowlisted
  (brand names, the "Munder Difflin" proper noun, one pure format
  string); the array-shape block now asserts locale parity since en
  carries no array values any more; the gated-dir floor rose 17 → 25.
- model-catalog / model-catalog-remote / provider-config: fixtures and
  provider lists track the synced catalog; the remote-overlay tests now
  pin the documented MERGE semantics (remote leads, unmentioned baked
  models kept — the 24 Sep incident rule), not replace.
- hive-task-mutation / task-ledger: the ledger re-keys cards to
  canonical ids with the caller's id as alias; patch/delete resolve by
  alias. AskMeTab answers via askMeActions → hiveAnswerQuestion.
- telemetry-funnel / worktree-deps / slack-timeout /
  hive-generated-docs: source checks followed the web-port extraction
  (index.ts → src/core/spawnAgent.ts, src/core/slackFiles.ts,
  src/main/office/startOffice.ts).
- telemetry-message-count: the composer enqueue gained { person: true };
  the count still sits at the composer's own submit.
- terminal-link-activation: URL opening factored into openTerminalUrl
  (the file's one openExternal caller); the gate check follows it.
- terminal-automation: the draft-expiry design was deliberately
  reversed (a draft holds delivery at any age; phantom drafts are
  settled by the empty line); pickers still expire at 30 min.
- hive-nudge / hive-windows-prompt / hive-pi-bootstrap: the 0.5.6 wake
  prints the messages themselves and the app files them (wakeFiling);
  the Stop-hook drain is gone; prompts no longer spell the inbox or
  memory.md absolutely. Tests pin the wake's closing lists (wakeIds
  round-trip), the wake's native-separator file naming, and the paths
  the prompt does give.
- mine-ignore-sync: the duplicated ignore list was deduplicated into
  src/shared/hiveRepo.ts (AGENT_IGNORE_LINES); the test pins the single
  home and that neither writer regrew a copy.
- hire-import: the Command Center cap handler is the last helper before
  the component's return; the slice follows.
- provider-automation: Grok's compact drops trailing focus text —
  field finding F5 (Grok 1.0.70) overruled its own docs.
- engine-availability: the repro inverted — grok/antigravity/qwen have
  installers now, classify installs-on-first-run and never block.
- compact-latch: the trigger decision moved to the pure
  shared/contextTriggerDecide.ts; Gate #109-2 lives there with a fourth
  condition (no delivery while a question is open).
- command-name-validation: the POSIX resolver walks PATH folders
  itself; the name is never interpolated into a shell command any more.
- codex-remote: resumes stay local by design (a remote resume refuses
  its permission flags; codex resume --help, 0.164.0) — --remote is
  stripped from resume argv, still prepended to fresh invocations.
- auto-mode-sandbox: the project cwd leads the sandbox allowWrite list
  since #449 (leaving it out broke git/builds with EPERM).
- worker-wake-stall: the open-turn rule (15 min) excuses a worker whose
  turn was open when the mail landed; the pre-mail-hook case is now
  asserted past that window, where the stall rule applies again.
- pi-bridge: the breaker ladder climbs on NEW evidence only (0.5.6);
  the constraining case now adds a ninth identical call before the
  second tick.

### Baseline
Full suite after the sweep: **942/944 pass, 0 failing** (the suite grew
by 4 tests as rewritten cases split). test:baseline: OK, no new
failures. baseline-failures.txt pruned 97 → 18 entries: exactly the 79
names failing at sweep start were removed (each fixed and verified
above); the 18 kept are the ones already passing on Linux before the
sweep — mostly symlink cases that pass here for environment reasons
(Windows Developer Mode still gates them there) plus the previous
batch's five. They stay listed until a Windows run confirms them.
Gates: typecheck 0, typecheck:server 0, test:server 0, build:web 0
(the tightened font-src is in the built dist/web/index.html).
Not browser- or Windows-verified: this sandbox is Linux, as before.

### The local-only backlog is closed
The dedicated `github push-files` command (privsep file reads, not
--arguments-json) has no 128 KB ceiling, and it carried all three files
that were stuck local-only: ar.json above (4e7a6ee), and with it the two
older items — src/main/hive.ts with the monotonic stamp() fix
(22eac657; read back from GitHub, `lastStampMs` present, and the delta
against the pristine tree is exactly the stamp change) and en.json
(eb3fc40; content-identical — the Skills keys had already been reverted
out of it in the previous batch, the modal's inline English defaults
being the shipped mechanism, so nothing was outstanding there).
Nothing from this sweep remains unpushed.

## 2026-11-29 — Licence auth pins, the Roamer bot, and a flake found by re-running (Muse (Meta AI))

Two user asks: (1) keep the Codex (ChatGPT licence) and Antigravity
(Google/Gemini licence) integrations functional, with the familiar
browser sign-in those tools use in VS Code/Cursor, so agents are easy to
create anywhere; (2) a bot option — idle agents goofing around with
coworkers, in character, at random times, spending a little of the
supervisor's credits under a tight limit.

### Licence auth — audited, already sound, now pinned by tests
Audit result: the design already protects both licences, and it is now
locked in by test/provider-licence-auth.test.cjs (8 tests):
- Codex: `codex login` (browser OAuth against ChatGPT) is the login
  command; `codex login status` is polled during setup; every worker's
  per-agent CODEX_HOME symlinks the user's own ~/.codex/auth.json in, so
  one sign-in serves the whole floor.
- Antigravity: agy has NO login subcommand and NO status command (both
  facts documented in-repo from agy 1.5.1) — it signs in on its first run
  by printing an accounts.google.com link, which the login watcher's
  dedicated recipe reads (joining the ~98-column wrapped rows, ignoring
  the Terms page that follows) and the panel offers as the sign-in step,
  in both the desktop and web spawners. The tests pin that nobody
  "invents" an `agy login` or a fake agy status check later.
- BYOK API keys are injected ONLY into opencode/crush/pi/qwen spawns
  (spawnAgent.ts gate) — a subscription CLI never receives an
  OPENAI_API_KEY/GEMINI_API_KEY that would move it off the licence.
No auth code needed changing; the value is the audit + the pins.

### The Roamer (src/main/roamer.ts, new)
- Beat started by startOffice (desktop + web), OFF by default
  (config.roamerEnabled), reads config fresh each beat.
- Every random 45–240 minutes it picks an IDLE agent (never the god,
  never archived/stopped/sleeping/on-hold/the assistant) and a random
  coworker, and asks the GOD provider/model for ONE in-character line
  (tease / compliment / dare / rumour / fortune / prank; the famous cast
  dynamics — Dwight despises Jim, Jim flirts with Pam, Michael despises
  Toby, Dwight flatters Michael — are spelled into the prompt) via a
  one-shot print run: claude -p, codex exec, agy --prompt, gemini -p.
- Spend is metered (~4 chars/token over prompt + reply) against a daily
  budget — config.roamerDailyTokenBudget, default 20,000, clamped
  1,000–200,000 in configUpdate — persisted in hive/roamer-ledger.json
  so a restart cannot reset it. Budget spent, provider without a
  one-shot form, or a failed call → a zero-cost template line instead:
  the budget is a hard ceiling.
- Delivery is ordinary hive mail (hive.send, act 'inform',
  requires_reply false) from the actor to the target, logged as
  {kind:'roamer'} in the hive log.
- Settings → General → Environment gains a "Roamer bot" row (staged
  toggle + budget input), beside Theme and Skin.
- test/roamer.test.cjs: 12 tests over pair picking, prompts/dynamics,
  one-shot argv, budget metering, template fallback, ledger persistence
  and day rollover.

### A correction on the all-940 sweep: the transcript flake
The sweep's "942/944, 0 failing" was true of its verification run, but
two later full runs each failed ONE test: transcript-usage's "repeat
reads with no change are stable" compared two readAgentUsage results
with deepEqual INCLUDING the result's own `asOf` timestamp, so it failed
whenever the reads crossed a millisecond boundary under load — a test
bug, not a product bug (the totals were always identical). The test now
excludes `asOf`. Recorded here so the sweep entry above is not read as
claiming the suite was flake-free.

### Verification
- New tests: provider-licence-auth 8/8, roamer 12/12, transcript-usage
  12/12 (all standalone).
- Full suite after the fixes: 944/946 pass, 0 failing, "OK: no new
  failures" (baseline still 18, untouched). One earlier full run in this
  session reported 167 spurious failures — root cause was the sandbox's
  /tmp at 100% (a 421 MB pristine-tree extraction left by an earlier
  diff); cleaned, and the re-run above is the true result.
- Gates: typecheck 0, typecheck:server 0, test:server 0, build:web 0;
  "Roamer bot" confirmed in the built web bundle.
- Not verified: a live roam against a real CLI login (needs the user's
  machine and their ChatGPT/Google sessions), and the Settings row by
  eye. The roamer is off by default, so nothing changes until he turns
  it on.

— Muse (Meta AI), 2026-11-29

### Editor-shared sign-in confirmed + Roamer instructions pop-up and dummy test bot — Muse (Meta AI), 2026-11-29

The user's follow-up on the licence work: Antigravity and Claude Code
authenticate inside VS Code / the editors, separate authentication may
not be allowed, so the app must ride on THAT sign-in (Codex or the VS
Code native extensions) rather than its own. Verified per provider and
pinned (test/provider-licence-auth.test.cjs, now 10 tests):

- Claude: the app never assigns a per-agent CLAUDE_CONFIG_DIR (hive.ts
  does not mention it); spawns read the operator's CLAUDE_CONFIG_DIR or
  the real ~/.claude (spawnAgent.ts), and ptyEnv deliberately KEEPS the
  operator's CLAUDE_CONFIG_DIR / CLAUDE_CODE_OAUTH_TOKEN ("Configuration,
  not identity"). The VS Code extension and the CLI share that store, so
  signing in inside VS Code signs in every agent. No HOME override
  anywhere in the spawn paths (the one CODEX_HOME assignment in
  spawnAgent points an agent at its OWNER's Codex home — sharing again).
- Antigravity: no home override of any kind; its hooks are installed
  into the real ~/.gemini (installAgyHooks), so agents use the login
  agy itself established (its first-run Google link, surfaced by the
  app) under the user's own Google account.
- Gemini CLI: only the hook system-settings file is per-agent
  (.gemini-hive, via GEMINI_CLI_SYSTEM_SETTINGS_PATH); the code comment
  and now a test pin that auth stays in the normal GEMINI_CLI_HOME.
- Codex: unchanged — auth.json linked from the real ~/.codex.
No auth code changed; the deliverable is the verification + the pins.

Roamer setup UX, as asked ("an instruction pop-up during this setup of
bot should already be there", "what about the test bot or the dummy
bot?"):

- "How it works" button in Settings → General → Environment's Roamer
  row opens a ClassicSheet instruction pop-up: what the bot does, who
  writes the lines (Michael's model, one tiny one-shot), the budget as
  a hard ceiling with free-line fallback, who gets picked, and what
  the Test bot does.
- "Test bot" button (in the row and in the pop-up) runs ONE dummy roam
  immediately: new 'roamer:test' channel (src/main/ipc/roamer.ts,
  registered by BOTH hosts) → createRoamerTest → roamOnce with
  { test: true } — the full path (pair picking, delivery, logging)
  with the model branch disabled, zero budget spent, the mail
  labelled "Roamer test — dummy run", the log entry marked test. The
  row reports the outcome inline ("Dummy roam sent — A → B: '…'"), or
  the plain reason it could not run (needs two agents, one idle).
  Works while the roamer is off — that is its point.
- cthApi.roamerTest() added; roamer.test.cjs grew to 14 tests
  (test-mode: no model call, no spend, labelled subject, log flag;
  createRoamerTest happy + lonely-floor paths).

Verification: roamer 14/14 and licence-auth 10/10 standalone; gates
typecheck 0, typecheck:server 0, test:server 0, build:web 0 with
"Test bot" and "How the Roamer bot works" in the built bundle; full
suite 944/946 pass, 0 failing, 18 in baseline — "OK: no new failures"
(the suite counts these harness-style files once each, so the +4
internal tests do not move the total). Not browser-verified from the
sandbox, as ever: the pop-up and the dummy roam want a by-hand click
on the user's machine; the dummy roam's inbox delivery is the same
hive mail path proven live in the §6 orchestration QA.

### Full QC pass — all parameters and workflows — Muse (Meta AI), 2026-11-29

At the user's word ("Run QC on all parameters and workflow"), a full
quality-control pass over the current build (HEAD 673ede0 + the one fix
below):

GATES (all green, run twice where noted): typecheck 0,
typecheck:server 0, test:server 0, build:web 0; full unit suite via
test:baseline 944/946 pass, 0 failing, 18 in baseline — "OK: no new
failures" (before and after the fix).

PARAMETERS audited:
- Config surface (155 keys in HarnessConfig): the recently added keys
  — seasonalTheme, roamerEnabled, roamerDailyTokenBudget — are present
  in all four mirrors (config.ts type + DEFAULTS, configUpdate
  sanitiser, cthApi type, renderer store type). traceMode is main-only
  by design (in DEFAULTS, default on, no renderer surface) — noted,
  not a defect. godProvider et al. flow through their dedicated
  setters, as pinned by settings-one-save.
- Providers: the model catalog's 13 providers exactly match the 13
  agent presets in agentProvider.ts — no orphan either way. Login
  coverage as designed (claude/codex/cursor/grok have login flows;
  antigravity deliberately none — see the licence-auth entry).
- Themes: season.css carries palette blocks for every season
  (halloween 4, kraken 5, winter 4, spring 4) across skin × mode;
  Settings picker matches the SEASONS list; skins office/professional.
- Roamer constants in range: gaps 45–240 min, budget default 20,000
  inside the 1,000–200,000 clamp, ledger persisted per day.
- Skills ↔ Kraken Village houses aligned (kraken-village +
  themes-and-skills suites, 11/11 this pass).

WORKFLOWS exercised live (qc-live.mjs, production server, throwaway
data dir): 15/15 PASS — boot + health; web app served at /; /api/config
401 without/with wrong token, 200 with token; redacted config carries
no raw key material; WS refused from an evil origin, opens locally;
WS invoke config:get (roamer off by default, budget 20000) and
roamer:test dispatching to the real handler, declining gracefully on
an empty floor; SIGKILL + reboot on the same data dir with state
persisted.

FINDING + FIX: seasonalTheme defaulted to `undefined` in DEFAULTS, so
JSON serialization dropped it — the parameter was ABSENT from every
served config until a theme was first picked (the one failing live
check). Fixed to 'none' with a signed comment: every consumer reads
the value through normalizeSeason(), where 'none' and undefined are
identical, and the Settings picker's stored-season comparison is
normalize-based, so behaviour is unchanged. Re-verified: typecheck 0,
theme suites 11/11, live parameter check now passes, full suite
unchanged at 944/946, 0 failing.

NOT covered (standing sandbox limits, unchanged): Electron GUI,
real-browser rendering of the new UI, live sessions on the user's real
CLI logins, Windows behaviour, and the previously recorded remainders
(T12/T16 items, in-office floor decor for the newer seasons).

### Default = the original office theme, proven + cross-window adoption fixed — Muse (Meta AI), 2026-11-29

At the user's word ("defaulted to the default office theme that was
there and in case if there are any other issues try fixing it"):

DEFAULTS verified on every axis — the fresh-install look is the
original office theme: light mode (theme.ts falls back to 'light'),
office skin (skin.ts falls back to 'office', "the shipped look"), and
no season (season.ts DEFAULT_SEASON 'none' since 0.5.8; config
DEFAULTS seasonalTheme 'none' after the QC fix).

PERSISTENCE proven live (qc-theme.mjs, production server, throwaway
data dir, 9/9 PASS): fresh config reads seasonalTheme 'none'; picking
Kraken Village over the real config:update WS path sticks; an invalid
season ('disco') is sanitised back to 'none'; Winter + roamerEnabled
survive a SIGKILL restart; returning to General sticks. So a pick
neither silently reverts nor fails to save — and the default neither
creeps nor sticks wrongly.

OTHER ISSUE FOUND + FIXED: cross-window appearance adoption was dead
code. theme.ts has carried adoptAppTheme for the detached IDE window
("follows its owner through the storage event") but nothing ever
called it — no storage listener existed anywhere, for any axis. Added
adoptSeason (season.ts) and adoptSkin (skin.ts) in the same
no-write-back shape, and design/adoptFromStorage.ts: one storage
listener for 'cth.theme' / 'cth.season.v2' / 'cth.skin', installed
from main.tsx, which every window loads. A detached window now follows
the owner's mode, season and skin; adopters never write back, so no
loops. Pinned in themes-and-skills.test.cjs (defaults on all axes +
adoption wiring + no-write-back).

Verification: typecheck 0; themes-and-skills + kraken-village 12/12;
build:web 0 with the listener in the bundle; full suite 945/947 pass,
0 failing, 18 in baseline — "OK: no new failures" (suite +1 for the
new test). Not browser-verified from the sandbox: the two-window
adoption wants a by-hand check with a detached window on the user's
machine.

### Orchestration simulation: allocation → work → skill audit → god — Muse (Meta AI), 2026-11-29

At the user's ask — simulate the environment the browser drives and
prove the whole flow: the god allocates, bots work individually and
submit results, and a result carrying a skill that needs audit is
routed to another bot BEFORE it reaches the god.

Built in the QA workspace (~/workspace/wma-dex-qa/sim/, same standing
as the qa-*/qc-* harnesses): `fakebin/fakecli`, a scripted stand-in
CLI that plays whichever agent the harness spawns it as, using ONLY
the real hive mechanics — identity from env (AGENT_ID/AGENT_DIR/
HIVE_ROOT), work arriving as inbox mail, replies via its own outbox,
temps started by writing spawn-requests/*.json. `sim-run.mjs` boots
the real production server, onboards over the browser's WS RPC, and
spawns the god with the identical pty:spawn call useHive.ts makes on
floor load.

RESULT: FULL FLOW PASS — 12/12 hops in ~6 seconds, each proven twice
(the agents' event log + the artefacts on disk):
god started → god allocated the job (spawn-request written) → worker
request consumed → worker started → worker did the job and mailed
its result → result delivered into the god's inbox → god routed it
to an auditor (second spawn-request) → auditor request consumed →
auditor started → auditor verified the result (marker + the correct
total) and mailed Audit: PASS → verdict delivered to the god's inbox
→ god accepted and wrote sim-final.json with the full chain.

Two findings worth recording:
- The god does not self-start on the server: the BROWSER spawns it
  (pty:spawn with the god's hive identity). The first sim run sat
  idle for exactly this reason; the driver now plays the browser's
  role faithfully. No app change needed — that is the designed split.
- The audit hop is a god behaviour built from existing mechanics
  (spawn-requests, mail acts, capabilities in the brief), not a
  separate hard-coded audit engine: the mechanics are now proven end
  to end; with real engines, Michael's orchestration judgement makes
  the same routing decision the scripted god made here.
- Benign observation: the server log shows a doubled addWorktree
  attempt per temp ("already exists"); the temps still start and the
  flow is unaffected.

The first pass also caught a bug in the sim DRIVER (a matcher passed
the agent string instead of the event) — the flow had actually
completed; the checker misread it. Fixed and re-run clean. No app
code changed in this entry. Not a real-browser run: the sandbox
cannot drive one against localhost (standing limit); everything the
browser would show was exercised through the same WS/HTTP surface
the browser itself uses, with scripted engines instead of live
models — a real-model run remains a by-hand check on the user's
machine.

### Orchestration simulation, ACTUAL CASE — Muse (Meta AI), 2026-11-29

The follow-up to the flow simulation, at the user's word "Test it
with actual case": same cast and mechanics (sim-run2.mjs +
fakebin/fakecli in ~/workspace/wma-dex-qa/sim/), but the job is real
work in a real repo. Fixture: a small project whose src/cart.js ships
a genuine bug — totalWithDiscount subtracts the percentage as a flat
amount and never rounds to cents — with a 5-test suite, 1 passing /
4 failing on main.

RESULT: FULL PASS — 14/14 hops in ~6 seconds, plus 2/2 independent
verifications by the driver:
- The worker ran the suite in its isolated worktree and SAW the real
  failures (pass 1 / fail 4), fixed src/cart.js, re-ran to 5/5,
  committed on branch sim-fix-cart (1 file, +4/−2) and mailed the god
  the real before/after counts and its diagnosis.
- The god routed the result to the auditor before accepting. The
  auditor cloned the repo FRESH, checked out sim-fix-cart, re-ran
  the shipped suite (5/5) and its own five edge probes with
  expectations computed from first principles (5/5) — verdicts in
  this sim are computed from real command output, never constants:
  a wrong fix would have produced Audit: FAIL and a rejection.
- The god accepted only after the PASS; sim-final.json records the
  chain and the branch.
- The driver then verified the accepted work itself: a fresh clone
  of sim-fix-cart passes 5/5, and main still fails — the fix lives
  only on the worker's branch, nothing leaked.

The engines remain scripted stand-ins (live models need the user's
own CLI logins on his machine); everything they produced, ran and
judged in this case was real.
