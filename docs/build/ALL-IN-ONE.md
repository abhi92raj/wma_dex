# Munder Difflin Web Build — All-in-one

> **Generated file — do not edit.** Source: `BUILD.md` and `docs/build/*.md`.
> Regenerate with `npm run docs:bundle`.
> Generated: 2026-11-29. Status is only as fresh as `progress.md` was at that time.
>
> **For an LLM reading this:** Part 2 (project brief) contains hard rules you must follow.
> Part 3 (progress) says what is already done. Work on one step at a time, as asked by the user.
> Links between files point to the original repo paths; every linked file is included below.

## Contents

1. [BUILD.md](#part-1--buildmd)
2. [docs/build/00-project-brief.md](#part-2--docsbuild00-project-briefmd)
3. [docs/build/progress.md](#part-3--docsbuildprogressmd)
4. [docs/build/repo-guide.md](#part-4--docsbuildrepo-guidemd)
5. [docs/build/repo-map.md](#part-5--docsbuildrepo-mapmd)
6. [docs/build/01-setup-and-gates.md](#part-6--docsbuild01-setup-and-gatesmd)
7. [docs/build/02-verify-steps-0-2.md](#part-7--docsbuild02-verify-steps-0-2md)
8. [docs/build/step-3-office-engine.md](#part-8--docsbuildstep-3-office-enginemd)
9. [docs/build/step-4-shared-ipc.md](#part-9--docsbuildstep-4-shared-ipcmd)
10. [docs/build/step-5-browser-replacements.md](#part-10--docsbuildstep-5-browser-replacementsmd)
11. [docs/build/step-6-orchestration-observability.md](#part-11--docsbuildstep-6-orchestration-observabilitymd)
12. [docs/build/step-7-packaging.md](#part-12--docsbuildstep-7-packagingmd)
13. [docs/build/prompts.md](#part-13--docsbuildpromptsmd)
14. [docs/build/qa-checklist.md](#part-14--docsbuildqa-checklistmd)
15. [docs/build/review-and-architecture.md](#part-15--docsbuildreview-and-architecturemd)

---

# Part 1 — BUILD.md

## BUILD.md — How to build the Munder Difflin web version

This is the **master guide**. It tells you (the person running the build) what to do, in what
order, and how to hand each piece of work to an AI coding assistant (Claude, ChatGPT/Codex,
Gemini, Cursor, Copilot, or any other LLM).

**Everything** for the web build lives in one folder, [`docs/build/`](docs/build/): the brief,
setup, step instructions, prompts, live progress log, QA checklist and the original review. Each
file is **self-contained**: give an LLM that one file plus the project brief and it has what it needs.

Prefer a single file? [`docs/build/ALL-IN-ONE.md`](docs/build/ALL-IN-ONE.md) contains all of them
in order — upload that one file to any LLM (see §7).

---

### 1. What we're building

Munder Difflin is a desktop (Electron) app that runs a team of AI agent CLIs as an "office".
We are making it **also run in a normal web browser**, served by a local Node server on this
computer, **without breaking the desktop app**.

Decisions already made (don't re-open them):

| Topic | Decision |
|---|---|
| Who can open the web version | **This computer only** (loopback + secret token). No accounts, no remote access. |
| Data | Web and desktop keep **separate** data folders. The web version never touches the desktop app's office. |
| Approvals / retries | **Enforced** — tasks needing approval wait in "Ask me"; retries stop at the limit. |
| Database | Keep the built-in `node:sqlite` fallback for the web server (Node ≥ 22.5). |
| Architecture | Reuse the desktop app's existing IPC contract over a WebSocket — don't hand-write one REST route per feature. |

---

### 2. The files

```
BUILD.md                                   ← you are here (master guide)
CLAUDE.md                                  ← same rules as the brief; auto-loaded by Claude Code (must stay in the root)
docs/build/
  00-project-brief.md                      ← ALWAYS give to the LLM
  01-setup-and-gates.md
  02-verify-steps-0-2.md
  step-3-office-engine.md
  step-4-shared-ipc.md
  step-5-browser-replacements.md
  step-6-orchestration-observability.md
  step-7-packaging.md
  prompts.md
  progress.md                              ← live status; ALWAYS give to the LLM
  repo-guide.md                            ← how to find code without scanning (give with any code task)
  repo-map.md                              ← generated: line indexes for the big files, routes, sizes
  repo-files.md                            ← generated: every source file + purpose (search, don't read)
  qa-checklist.md
  review-and-architecture.md
  ALL-IN-ONE.md                            ← generated: every file above in one document (minus repo-files)
```

| Group | File | What it is | Give it to an LLM? |
|---|---|---|---|
| **Always** | [00-project-brief.md](docs/build/00-project-brief.md) | Context, architecture, decisions, hard rules, commands, report format | Every session |
| | [progress.md](docs/build/progress.md) | **Live status**: steps done, environment blockers, known failures, decisions, handoff notes | Every session |
| **Find code** | [repo-guide.md](docs/build/repo-guide.md) | What never to open, which big files to read only in windows, task → file table, search recipes, token habits | Any code task |
| | [repo-map.md](docs/build/repo-map.md) | Generated: every IPC channel `name:line` in `index.ts`, method indexes for `hive.ts` & co., all server routes | Any code task |
| | [repo-files.md](docs/build/repo-files.md) | Generated: all ~550 source files with line count + purpose — **search it** | Only if it can search files |
| **Setup** | [01-setup-and-gates.md](docs/build/01-setup-and-gates.md) | Requirements, safe package installs, moving out of OneDrive, the 5 gates, manual run, git habits | When it runs commands |
| **Steps** | [02-verify-steps-0-2.md](docs/build/02-verify-steps-0-2.md) | Hand-check the finished security + terminal work | Task |
| | [step-3-office-engine.md](docs/build/step-3-office-engine.md) | Run the agent engine on the server | Task |
| | [step-4-shared-ipc.md](docs/build/step-4-shared-ipc.md) | Every desktop feature callable from the browser | Task (12 sub-tasks) |
| | [step-5-browser-replacements.md](docs/build/step-5-browser-replacements.md) | Folder picker, uploads, links, notifications, hidden desktop controls | Task |
| | [step-6-orchestration-observability.md](docs/build/step-6-orchestration-observability.md) | Fix + finish orchestration and observability | Task |
| | [step-7-packaging.md](docs/build/step-7-packaging.md) | Native modules, one-port production build, README | Task |
| **Use** | [prompts.md](docs/build/prompts.md) | Copy-paste prompts: start, continue, chat-only, review, QA, debug, handoff | You paste these |
| **Test** | [qa-checklist.md](docs/build/qa-checklist.md) | ~190 feature checks with expected results, per step | QA runs |
| **Background** | [review-and-architecture.md](docs/build/review-and-architecture.md) | Original review: findings, measured gaps, target architecture | Reference only |
| **Bundle** | [ALL-IN-ONE.md](docs/build/ALL-IN-ONE.md) | Generated single file with all of the above | When one upload is easier |

---

### 3. Order of work

| # | Task | File | Status (see progress log) | Needs |
|---|---|---|---|---|
| 0–2 | Baseline, security, terminals | — | Done | — |
| A | Move the repo out of OneDrive | `01-setup-and-gates.md` §3 | **You** | Close VS Code first |
| B | Hand-check steps 0–2 | `02-verify-steps-0-2.md` | Not done | A browser |
| 3 | Agent engine on the server | `step-3-office-engine.md` | Done (reported) | — |
| 4 | Shared IPC contract (12 sub-tasks, one per session) | `step-4-shared-ipc.md` | Mostly done (Slack/webhooks group read-only in browser) | Step 3 |
| 5 | Browser replacements | `step-5-browser-replacements.md` | Done | Step 4 |
| 6 | Orchestration + observability | `step-6-orchestration-observability.md` | Done | — |
| 7 | Packaging + docs | `step-7-packaging.md` | In progress: `start:web` works; 7.1 fixed in code (Electron GUI launch unverified); 7.2 `build:server` added, not run; fresh-clone rehearsal left | — |
| QA | Full QA pass | `docs/build/qa-checklist.md` | **0 / 156 recorded** | After each step + before release |

The live to-do list is in [`docs/build/progress.md` §1a](docs/build/progress.md#1a-to-do-evaluated-2026-11-29).

**One step (or sub-step) per LLM session.** Small, finished pieces beat one huge half-done change.

---

### 4. How to run one step with any LLM

1. **Check status.** Open `docs/build/progress.md`; find the next step and read the last
   handoff note.
2. **Make a checkpoint.** In a terminal in the repo: `git status` (should be clean), then
   `git switch -c web/step-<n>` (a branch per step makes it easy to throw work away).
3. **Give the LLM these files** (attach or paste, in this order):
   1. `docs/build/00-project-brief.md`
   2. `docs/build/progress.md`
   3. the step file (e.g. `docs/build/step-3-office-engine.md`)
   4. `docs/build/repo-guide.md` + `docs/build/repo-map.md` (so it finds code without scanning)
   5. `docs/build/01-setup-and-gates.md` (if the LLM will run commands)
4. **Paste the "Start a step" prompt** from `docs/build/prompts.md`.
5. **If the LLM can't read your files itself** (a chat-only tool), it will ask for specific files;
   paste them. The step files list exactly which source files are needed.
6. **When it says it's done, run the gates yourself** (`01-setup-and-gates.md` §4). Don't accept
   "done" without them.
7. **Review**: optionally give a *different* LLM the "Review a step" prompt with the diff
   (`git diff main`).
8. **Record**: make sure `docs/build/progress.md` has the status update and handoff note.
9. **Merge**: `git switch main; git merge web/step-<n>`.

If a step goes wrong: `git switch main; git branch -D web/step-<n>` and start again.

---

### 5. Rules every LLM must follow (summary)

Full list in `00-project-brief.md`. The non-negotiables:

1. The **desktop app must keep working** — every change to shared code is behaviour-preserving.
2. **Never weaken security** (token, JSON-only, Origin/Host checks, loopback bind).
3. **Never run a plain `npm install`** — it breaks the web server. Use the safe install in
   `01-setup-and-gates.md`.
4. **Never launch the desktop app against the real office** — you have it installed with real agents.
5. **Never edit a test to make it pass**; never hide a failure.
6. **Never log or return secrets.**
7. **Ask the user** before schema changes, deleting files it didn't create, or anything touching
   the desktop app's data.
8. **Always update `docs/build/progress.md`** at the end of a session.

---

### 6. Definition of done (whole project)

- [ ] Every gate in `01-setup-and-gates.md` §4 passes.
- [ ] `npm run start:web` on a fresh clone serves the app in the browser on one port.
- [ ] All sections of `docs/build/qa-checklist.md` pass in Chrome and Edge (Firefox nice to have).
- [ ] Desktop regression section (QA §15) passes.
- [ ] README has a "Run in the browser" section.
- [ ] `docs/build/progress.md` shows every step "Done (verified)".

---

### 7. The single-file bundle (`ALL-IN-ONE.md`)

`docs/build/ALL-IN-ONE.md` is **generated** from this file and every file in `docs/build/`, in
reading order, with a table of contents. Use it when an LLM takes one upload more easily than many
files (ChatGPT/Gemini web, a project knowledge base, etc.).

- **Regenerate it** after any doc changes, and always after `progress.md` is updated:
  `npm run docs:bundle`
- **Never edit it by hand** — edit the source file, then regenerate.
- It's large; for a single step, the brief + progress + that step's file is cheaper and sharper.

---

# Part 2 — docs/build/00-project-brief.md

## 00 — Project Brief (give this to every LLM, every time)

You are a coding assistant working on **Munder Difflin**, an open-source Electron desktop app
(TypeScript, React, Node) that runs a team of AI agent CLIs (Claude Code, Codex, Gemini CLI, …) as
an "office" the user can watch. Each agent is a real terminal process with a folder, memory and
mailbox. Agents talk through the **hive**: a local git repo of plain files (outbox → inbox).
"Michael" (internally `god`) is the orchestrator agent.

### The project you're helping with

**Porting the app to run in a web browser** with a local Node server, **while the Electron app
keeps working unchanged.**

```
 Browser (React renderer, unchanged)         Electron (unchanged)
   window.cth  ──HTTP /api/* + WS /ws──►       window.cth ──IPC──► src/main/index.ts
                        │
                        ▼
   src/server/  (Node server on 127.0.0.1:3001)
     ├─ index.ts        boot sequence
     ├─ httpApi.ts      tiny router (no Express), JSON only
     ├─ wsServer.ts     WebSocket: broadcast events + RPC (ws.handle)
     ├─ security.ts     token, Origin/Host checks
     ├─ routes.ts       REST routes (~56)
     ├─ scrollback.ts   terminal output buffer for reconnects
     └─ serverPaths.ts  data dir (~/.munder-difflin or MD_DATA_DIR), secrets, token, APP_VERSION
```

### Key facts

| Thing | Fact |
|---|---|
| OS / shell | Windows 11, PowerShell 5.1 (no `&&`; use `;` and `if ($?) { }`). Git Bash also available. |
| Node | 24.x (web server needs ≥ 22.5 for `node:sqlite`). |
| Electron main | `src/main/index.ts` — **8,415 lines**, 221 `ipcMain` handlers (lines ~1246–7733). Being split up. Excluded from the server's tsconfig. |
| Electron preload | `src/preload/index.ts` — 1,925 lines; defines `window.cth` (427 keys) via `ipcRenderer`. This is the IPC contract. |
| Browser bridge | `src/renderer/src/api/client.ts` — installs `window.cth` when not in Electron. Today it maps only ~82 methods; 135 renderer-used methods are unmapped. |
| Host abstraction | `src/core/host.ts` (`OfficeHost`), implemented by `src/main/electronHost.ts` and `src/server/webHost.ts`. |
| Hive | `src/main/hive.ts`. `HiveTask.status` is `'todo' \| 'doing' \| 'blocked' \| 'done'`; owner field is `assignee`; `priority` is a number; human questions are `humanQA`. |
| Tests | `test/*.test.cjs` (unit, Node test runner), `test/server-*.test.mjs` (server, run against a live temp server). |
| Native modules | `node-pty` uses a Node-API prebuild shared by Node and Electron. `postinstall` rebuilds only `better-sqlite3` for Electron; the web server uses built-in `node:sqlite`. GUI launch still needs a separate-profile check (B-ENV-4). |

### Decisions already made — do not re-open

1. Web version is **this computer only**: loopback bind + token. No accounts, no TLS, no remote.
2. Web and desktop use **separate data folders**. Never read or write the desktop app's data.
3. Approvals and retry limits are **enforced** (via the existing `blocked` + `humanQA` / "Ask me" flow).
4. Keep the `node:sqlite` fallback.
5. Architecture: **reuse the Electron IPC contract over WebSocket**; channel names identical to Electron.
6. Unit-test gate is "**no new failures**" vs `test/baseline-failures.txt` (97 known upstream failures).

### Hard rules

1. **Electron must keep working.** Code moved out of `src/main/index.ts` must behave exactly the
   same for Electron. If you can't verify something, say so.
2. **Don't weaken security** in `security.ts`, `httpApi.ts`, `wsServer.ts`: token auth,
   `application/json` only, Origin/Host checks, loopback bind. No temporary bypasses, no
   `Access-Control-Allow-Origin: *`.
3. **Never log, print or return secrets** (API keys, Slack tokens, `.api-token`, `.secret-key`).
   `GET /api/config` stays redacted; add new secret fields to the redaction.
4. **No silent fallbacks.** An unhandled call must fail loudly, never return `undefined` as success.
5. **Channel names match Electron byte for byte** (`pty:data:<id>`, `pty:exit:<id>`, `hive:…`).
6. **Don't edit tests to make them pass.** Fix the code, or explain and ask.
7. **Use the install procedure in `01-setup-and-gates.md`.** The selective postinstall rebuilds only
   Electron's `better-sqlite3`; `node-pty` remains usable by the web server. Add packages with `--save`/`--save-dev`.
8. **Never launch the Electron app** (`npm run dev`) against the default profile — the user has the
   desktop app installed with a real office and real agents.
9. **Use throwaway data** for manual tests: a temp `MD_DATA_DIR` and a temp hive folder.
10. **One step / sub-step at a time.** Don't do work from later steps.
11. **Ask the user before**: changing `HiveTask`'s schema, deleting files you didn't create,
    adding dependencies with native code, anything that affects the desktop app's data.
12. **Finish every session by updating `docs/build/progress.md`** (status, decisions, known
    failures, handoff note), then run `npm run docs:bundle` to refresh `docs/build/ALL-IN-ONE.md`.
13. **Don't scan the repo.** Use `docs/build/repo-guide.md` (what never to open, search recipes) and
    `docs/build/repo-map.md` (line indexes for `index.ts`, `hive.ts`, routes). Never open `node_modules/`,
    blog/media folders or the i18n `locales/*.json`; read big files (`index.ts`, `hive.ts`, preload) only in
    line windows. Ask for a path rather than sweeping folders.

### Commands

| Purpose | Command |
|---|---|
| Type checks | `npm run typecheck` (Electron node + web), `npm run typecheck:server` |
| Unit tests gate | `npm run test:baseline` |
| Server tests | `npm run test:server` (own temp data dir + random port) |
| Builds | `npm run build` (Electron), `npm run build:web` |
| Dev | `npm run dev:server` (:3001) + `npm run dev:web:vite` (:3000), or `npm run dev:web` |
| Ports in use? | `Get-NetTCPConnection -LocalPort 3001,3000 -State Listen` |

### How to report back (every session)

End with:

```
Step:          <n.m — title>
Changed:       <files, one line each with what changed>
Gates:         typecheck ✓/✗ | typecheck:server ✓/✗ | test:baseline ✓/✗ (n new) | test:server ✓/✗ (x/y) | build ✓/✗
Manual checks: <what you tried in the browser, results>
Not verified:  <what and why>
Next:          <exact next sub-step>
Progress log:  updated ✓/✗
```

If you can't run commands yourself (chat-only), give the user the exact commands to run and ask for
the output before claiming anything works.

---

# Part 3 — docs/build/progress.md

## Web Port — Progress Log

The single place for **status**. The plan ([review-and-architecture.md](./review-and-architecture.md)) holds
instructions only; don't write status into it. Update this file at the end of every work session.

---

### 1. Status by step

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

#### Gate results — 2026-11-29 (with the uncommitted step 7.1/7.2 changes)

| Gate | Result |
|---|---|
| `npm run typecheck` (node + web) | Pass |
| `npm run typecheck:server` | Pass |
| `npm run test:baseline` | Pass — 814/922, 97 known failures, 0 new |
| `npm run test:server` | Pass — 58/58 |
| `npm run build` (Electron) | Pass |
| `npm run build:web` | Pass |
| `npm run build:server` | Pass — `out/server/index.cjs` 1.4 MB; boots on a temp `MD_DATA_DIR` (`MD_NO_GOD=1`, port 3399), `/api/health` 200 `{"ok":true,"version":"0.6.0"}` |

---

### 1a. To do (evaluated 2026-11-29)

Work top to bottom. **You** = needs the user; **Agent** = an LLM session can do it.

#### Now — finish and commit the open step 7 work

| # | Task | Who | Done when |
|---|---|---|---|
| ~~T1~~ | ~~Run `build:web` + `build:server`; bundle boots~~ | Done 2026-11-29 | See gate table |
| ~~T2~~ | ~~Commit the step 7.1/7.2 work~~ | Done 2026-11-29 | — |
| T3 | Decide whether `start:web` switches from tsx to the bundle (`node out/server/index.cjs`, per step 7.4) or stays on tsx (D20). If it switches: update `tools/start-web.cjs`, README, and `server-static` test | **You** decide, Agent implements | Decision recorded; README matches |
| T4 | Electron GUI launch with a **throwaway profile** (`--user-data-dir` to a temp folder, temp hive), never the installed office | Agent, with **your** OK | Window opens, terminal spawns, SQLite loads; then close B-ENV-4 |
| T5 | Fresh-clone rehearsal (step 7.6): clone to a temp folder → `npm install` (as in `01-setup-and-gates.md` §2) → `build:web` → `build:server` → `start:web`; record each step | Agent | App works end to end in the browser from the fresh clone |
| T6 | After T4 + T5 pass: relax the "never run a plain `npm install`" rule in `CLAUDE.md` and §2a above to match the selective postinstall. Until then the old rule stands | Agent, with **your** OK (CLAUDE.md is a rules file) | Rule text matches what was proven |

#### Next — verification nobody has recorded yet

| # | Task | Who | Done when |
|---|---|---|---|
| T7 | Hand-check steps 0–2 (`02-verify-steps-0-2.md`): security by hand, terminal `dir` + refresh keeps scrollback | Agent (headless Edge) or **You** | QA §1, §5 marked |
| T8 | Manual browser check 3.6 / onboarding with a real engine. It starts Michael on your Claude subscription, so it needs your OK. A fake CLI covers most of it without that | **You** OK, or Agent with a fake CLI | QA §2, §6 marked |
| T9 | Full QA pass: `qa-checklist.md` has **0 / 156** items marked. Fill the test-run record and mark each item `[x]`/`[!]` | Agent + **You** | Every section marked; failures filed in §3 |
| T10 | QA §15 desktop regression (needs T4) | Agent, with **your** OK | §15 all `[x]` |
| T11 | QA §16 packaging and §17 cross-browser (Chrome + Edge) | Agent / **You** | §16, §17 marked |
| T12 | Live checks that so far are only typechecked: scheduler timers (missions, context triggers), heartbeat quiet-floor, agent sleep/wake, server restart recovery of a sleeping agent | Agent (fake CLI, throwaway hive) | Each observed once; noted in handoff |

#### Open decisions and remaining features

| # | Task | Who | Notes |
|---|---|---|---|
| T13 | **D22**: port Slack / webhooks / Telegram / trigger history (22 channels, ~1,000 lines of desktop state) or keep the read-only stand-ins | **You** decide | If ported: needs T4 first so the desktop side can be verified |
| T14 | Remaining unported channels: `app:resetAll` (refused in browser), `voice:terminal` and `hive:textSearch` (no handler upstream either) | **You** decide | Leave as-is unless you want reset in the browser |
| ~~T15~~ | ~~Hide desktop-only controls in web mode~~ | Done 2026-11-29 | `isWebHost()` (`src/renderer/src/api/hostKind.ts`) hides window menu button, update toast, Settings → Updates, Graphics, onboarding "Open at login". Not yet looked at in a real browser |
| T16 | Worker parity gaps: desktop's integration reports and preserved-worktree GC aren't mirrored on the server | Agent | Depends partly on T13 |

#### Environment (you)

| # | Task | Notes |
|---|---|---|
| T17 | Move the repo out of OneDrive (B-ENV-3, §2b) | Avoids `EPERM` locks during installs |
| T18 | Optional: turn on Windows Developer Mode (B-ENV-5) | Lets 13 symlink tests run |

**Project is done when** (BUILD.md §6): T1–T11 pass, every step in §1 is "Done (verified)".

---

### 2. Environment blockers

| ID | Problem | Status | Fix / notes |
|---|---|---|---|
| B-ENV-1 | `git` not installed | **Fixed** 2026-11-28 | Git for Windows 2.56.1 installed (winget). Repo initialised on `main`; baseline commit `1aafb95`. Local repo identity set (not global). |
| B-ENV-2 | `electron` devDependency missing | **Fixed** 2026-11-28 | Installed with `npm install --ignore-scripts --allow-git=all` and a one-off HTTPS rewrite for `@electron/node-gyp` (see §2a). Electron binary downloaded. All typechecks and `npm run build` pass. |
| B-ENV-3 | Repo lives under OneDrive | **Open — user** | OneDrive locked files during install (`EPERM` on `node_modules/.tsx-*`). Move to e.g. `C:\dev\munder-difflin` (see §2b), or exclude the folder from sync. |
| B-ENV-4 | One `node_modules`, two native ABIs | **Mostly fixed** 2026-11-29 (uncommitted) — GUI launch unverified | Measured: Node 24.19 = ABI 137, Electron 32.3.3 = ABI 128. `node-pty` 1.1.0 ships a Node-API prebuild that spawned `cmd.exe` under both runtimes. `postinstall` now rebuilds **only** `better-sqlite3` for Electron (`electron-rebuild -f -w better-sqlite3`); the web server keeps `node:sqlite` (D3). `electron-builder.yml` `npmRebuild: false` (D23). **Still open:** an Electron GUI launch with a throwaway profile, and a fresh-clone plain `npm install` proving both apps still work. Until then keep the safe install in §2a. |
| B-ENV-5 | Symlink tests need permission | Open — optional | 13 unit tests fail with `EPERM: symlink`. Turning on Windows **Developer Mode** (Settings → System → For developers) lets them run. Not required for the port. |

#### 2a. Installing packages safely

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

#### 2b. Moving the repo out of OneDrive (user)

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

### 3. Known failures (baseline)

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

### 4. Decisions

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

### 5. Plan corrections

| Date | Plan section | What changed |
|---|---|---|
| 2026-11-28 | §3 Minor, C3, env gaps | Stale items struck through / moved here. |
| 2026-11-28 | §5 gate | Gate now uses `typecheck:server`, `test:baseline`, and `npm run build`. |
| 2026-11-28 | step-3 §3.4, §3.5 | Hive change while running is refused (D10), floor lock added (D11). Test: routed messages get a new harness id (match by subject); `outbox/.sent` must exist; hive commits are batched over 5 min, so no "routed commit within 10 s". |

---

### 6. Handoff notes (newest first)

Template, one per session:

```
### <date> — <agent/session> — step <n.m>
Done:        <what changed, files>
Verified:    <commands run + result summary; QA checklist items tried>
Not verified:<what and why>
Next:        <exact next sub-step>
Watch out:   <traps, flaky tests, half-finished work>
```

#### 2026-11-29 — T15 hide desktop-only controls in the browser
Done:        `src/renderer/src/api/hostKind.ts` (`isWebHost()`, true only when client.ts sets
             `platformKind:'web'`; Electron preload never does). Guarded: `App.tsx` WindowMenuButton +
             UpdateToast; `SettingsModal.tsx` UpdatesSection (+ its divider) + GraphicsSetting;
             `OnboardingWizard.tsx` "Open at login". Test `test/web-hides-desktop-controls.test.cjs`.
Verified:    typecheck ✓ | test:baseline ✓ (0 new) | new test 2/2 | build ✓ | build:web ✓.
Not verified:Not viewed in a browser or Electron (desktop path is unchanged by construction: guard is
             false when `platformKind` is undefined). `sleepScreen` needs no hiding (no button).
Next:        T3 (your call), then T4/T5.

#### 2026-11-29 — status evaluation + to-do list (docs only)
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

#### 2026-11-29 — isolated worker lifecycle check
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

#### 2026-11-28 — worker paths and home validation
Done:        Server workers now reject relative request folders, use the first existing registered repo,
             create missing hive project folders through the shared guard, and refuse clones whose source
             folder vanished. Cloning a non-Git folder creates a private worker folder. Browser home setup
             and home changes expand `~` and refuse relative paths before creating or saving anything.
Verified:    `typecheck:server` ✓ | `typecheck` ✓ | `diff --check` ✓.
Not verified:No live worker spawn was attempted; no app tests were run.
Next:        Continue the remaining browser path and lifecycle parity review; run a fake-CLI worker flow when
             runtime validation is explicitly requested.

#### 2026-11-28 — server workers and heartbeat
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

#### 2026-11-28 — continue session: uploads + inbound stand-ins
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

#### 2026-11-28 — server scheduler session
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

#### 2026-11-28 — server agent demand session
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

#### 2026-11-28 — review of the other agent's 4.4.5/4.4.6 + finish session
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

#### 2026-11-28 — CLI setup and Codex approvals — step 4.4.6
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

#### 2026-11-28 — review of Gemini's step 4 work + core browser flow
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

#### 2026-11-28 — step 4.4.4 session — control:* IPC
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

#### 2026-11-28 — step 4.4.3 session — hive:* IPC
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

#### 2026-11-28 — step 4.4.2 session — workers, hire, roster, floor IPC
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

#### 2026-11-28 — step 4.4.1 session — pty, terminal, session IPC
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

#### 2026-11-28 — step 4.5 session — IPC coverage guard test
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

#### 2026-11-28 — step 4.3 session — server IPC registry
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

#### 2026-11-28 — step 4.2 session — browser CthTransport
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

#### 2026-11-28 — step 4.1 session — transport-agnostic preload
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

#### 2026-11-28 — repo guide session (docs/tooling only, no app code)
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

#### 2026-11-28 — step 3 session (continued from another agent's uncommitted work)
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

#### 2026-11-28 — environment fix session — step 0 completion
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

#### 2026-11-28 — review session — steps 0–2 (reported by previous agent)
Done:        Server typecheck fixed; `test:server` runner; security layer; PTY channel fix;
             scrollback buffer + replay.
Verified:    `npm run test:server` 17/17 (re-confirmed in the session above).

---

# Part 4 — docs/build/repo-guide.md

## Repo Guide — find things without scanning the repo

**Audience:** any LLM or person working on this repo. **Goal:** spend tokens on the code that
matters, not on scanning. The folder is ~1.6 GB: ~400 MB tracked (mostly blog/media) plus 1.1 GB of `node_modules`;
the code you'll ever need is ~128k lines in `src/`, and any single task touches a few hundred of them.

**How to use, in order:**
1. Read this guide (≈3k tokens).
2. Read [`repo-map.md`](./repo-map.md) (generated, ≈6k tokens): directory sizes, biggest files, and
   **line indexes** for `src/main/index.ts`, `hive.ts`, `pty.ts`, `hookServer.ts`, `config.ts`, plus
   every server route.
3. Search [`repo-files.md`](./repo-files.md) (generated, ≈17k tokens — **search it, never read it whole**):
   every source file with its line count and one-line purpose.
4. Open only the files/line windows you need (§4 recipes).

Both maps are regenerated by `npm run docs:map` (also part of `npm run docs:bundle`). If a line number
in a map looks off, the code moved — search for the name instead of guessing.

---

### 1. Never open these (no task in the web port needs them)

| Path | Size | What it is |
|---|---|---|
| `node_modules/`, `.tools/node_modules/` | 1.1 GB (30.5k files) + 38 MB | Dependencies. Type questions → read the one `.d.ts` you need, by exact path. |
| `out/`, `dist/` | 34 MB + 18 MB build output | Generated by `npm run build` / `build:web`. |
| `docs/blog/` | 161 MB, 2.5k files | Website blog. |
| `blog/` | 150 MB, 2.4k files | Blog source. |
| `docs/media/`, `docs/pr-evidence/`, `docs/evidence/`, `docs/assets/`, `docs/screenshots/`, `docs/hires/`, `docs/r/`, `docs/pro/` | ~80 MB | Images, videos, PR screenshots, marketing. |
| `landing-remotion/`, `seo/`, `prototypes/`, `evidence/`, `tools/landing-*`, `tools/ph-*`, `tools/mapgen/` | — | Marketing site, video, map generation. |
| `.claude/skills/` | 13 MB | Unrelated illustration skill (images). |
| `build/` | icons | electron-builder resources. |
| `src/renderer/src/assets/` | binary | Fonts, tilesets, sprites. |
| `src/renderer/src/i18n/locales/*.json` | **120–165 KB each** | Translations. Never open; search for the key (§4). |
| `package-lock.json` | 456 KB | Lockfile. `npm ls <pkg>` instead. |
| `CHANGELOG.md` | 120 KB | Release history. Search it for a version or keyword if ever needed. |
| `docs/build/ALL-IN-ONE.md` | ~130 KB | Bundle of the build docs — a duplicate of files you can open individually. |
| `docs/build/repo-files.md` | 65 KB | Search only. |
| `test/baseline-failures.txt` | — | Only `tools/check-test-baseline.cjs` needs it. |
| `.git/` | — | Use `git log/show/diff` with paths. |

Paste-ready ignore list for tools that support one (e.g. Cursor's `.cursorignore`, Gemini Code
Assist's `.aiexclude`) — check your tool's docs for the exact file name:

```
node_modules/
.tools/node_modules/
out/
dist/
blog/
docs/blog/
docs/media/
docs/pr-evidence/
docs/evidence/
docs/assets/
docs/screenshots/
docs/hires/
landing-remotion/
seo/
prototypes/
evidence/
.claude/skills/
src/renderer/src/assets/
src/renderer/src/i18n/locales/
package-lock.json
docs/build/ALL-IN-ONE.md
```

---

### 2. Never read these whole — use the map's line index and read a window

| File | Lines | Use instead |
|---|---:|---|
| `src/main/index.ts` | ~8,400 | `repo-map.md` §3 (every IPC channel `name:line`) and its top-level function list. Read ±60 lines around the target. |
| `src/main/hive.ts` | ~5,600 | `repo-map.md` §4 (types + every `HiveManager` method `name:line`). |
| `src/preload/index.ts` | ~1,900 | Search the method name (§4). One method is 3–10 lines. |
| `src/renderer/src/scene/office/OfficeFloor.tsx`, `hooks/useHive.ts`, `store/store.ts`, `components/CommandCenterPanel.tsx`, `components/terminalPool.ts`, `ide/IdePanel.tsx`, `components/SettingsModal.tsx`, `components/AddAgentModal.tsx` | 1,200–2,000 each | Search for the `cth.<method>` call or the component/function name; read the window. |
| `src/main/config.ts` | ~1,350 | `repo-map.md` §7, or search the config key. |
| `src/main/pty.ts` | ~1,200 | `repo-map.md` §5. |

Rule of thumb: **a read over ~300 lines needs a reason.** Most edits need 40–150 lines of context.

---

### 3. Where things are (by task)

| If the task is about… | Start at | Then |
|---|---|---|
| Web server boot / office start | `src/server/index.ts` | `src/main/office/startOffice.ts` |
| A REST route | `repo-map.md` §9 (path → `file:line`) | `src/server/routes.ts` |
| Auth, token, CSRF, Origin | `src/server/security.ts` | `httpApi.ts`, `wsServer.ts` (upgrade) |
| WebSocket events / RPC | `src/server/wsServer.ts` | `src/renderer/src/api/client.ts` |
| Terminal output / scrollback | `src/server/scrollback.ts` | `src/main/pty.ts` (`flushOutput`, `safeSend`) |
| A desktop feature to port (step 4) | `repo-map.md` §3: channel → line in `src/main/index.ts` | preload method (§4 recipe), renderer callers (§4 recipe) |
| Browser bridge (`window.cth` in browser) | `src/renderer/src/api/client.ts` | `src/preload/index.ts` for the Electron original |
| Hive: messages, routing, tasks, registry | `repo-map.md` §4 → `src/main/hive.ts` method | `HIVE.md` for the design (11 KB) |
| Task board / Ask me | `HiveTask`, `HumanQA` in `hive.ts` (map §4) | `components/CommandCenterPanel.tsx` |
| Config keys / data dir | `src/main/config.ts` | `src/core/paths.ts`, `src/server/serverPaths.ts` |
| Secrets / keys | `src/core/secrets.ts`, `src/main/sealedStore.ts` | never log values |
| Host abstraction (Electron vs web) | `src/core/host.ts` | `src/main/electronHost.ts`, `src/server/webHost.ts` |
| Floor lock (one app per hive) | `src/main/floorLock.ts` (pure Node) | `src/main/floorGate.ts` (Electron dialogs) |
| Agent hooks from CLIs | `src/core/hookServer.ts` | map §6 |
| Circuit breaker / control | `src/main/breaker.ts`, `src/main/control.ts` | |
| Telemetry / cost | `src/main/telemetry.ts` | `src/server/observability.ts` |
| Orchestration / templates (new) | `src/server/orchestration.ts`, `agentTemplates.ts` | `components/ObservabilityDashboard.tsx` |
| UI styling | `DESIGN.md` tokens | `src/renderer/src/design/` |
| Shared types / pure helpers | search `repo-files.md` under `src/shared/` | 130 small files, one concept each |
| Tests for a module | §4 recipe | `test/*.test.cjs`, `test/server-*.test.mjs` |
| Project status / rules | `docs/build/progress.md`, `docs/build/00-project-brief.md` | |

Architecture background, only if needed: `docs/ARCHITECTURE.md` (6 KB), `HIVE.md` (11 KB),
`SPEC.md` (16 KB), `docs/build/review-and-architecture.md`.

---

### 4. Search recipes (cheap, exact)

PowerShell (`Select-String`) shown; `rg`/`grep -n` work the same in Git Bash. Claude Code's Grep tool
is fastest and respects `.gitignore`.

```powershell
# Where is IPC channel X handled in Electron main?   (or look it up in repo-map.md §3)
Select-String src\main\index.ts -Pattern "ipcMain\.(handle|on)\('hive:wake'"

# How does the preload expose method m?  (key definition, 1–10 lines) — e.g. hive:wake is wakeAgent
Select-String src\preload\index.ts -Pattern "^\s+wakeAgent\s*[:(]"

# Who in the UI calls window.cth.m?
Select-String -Path src\renderer\src -Recurse -Include *.ts,*.tsx -Pattern "cth\.wakeAgent\b" | Select Path,LineNumber

# Is m mapped in the browser bridge?
Select-String src\renderer\src\api\client.ts -Pattern "\bwakeAgent\b"

# A HiveManager method body: get its line from repo-map.md §4, then read ~80 lines from there.

# A config key
Select-String src\main\config.ts -Pattern "orchestratorMaySpawn"

# A translation string — search the English file only, never open it
Select-String src\renderer\src\i18n\locales\en.json -Pattern "Command Center" | Select -First 5

# Tests that touch a module
Select-String test\*.cjs -Pattern "floorLock" -List | Select Path

# Which file does X (by purpose)?
Select-String docs\build\repo-files.md -Pattern "scrollback|floor lock"

# What changed recently (instead of re-reading files)?
git log --oneline -10 ; git diff --stat HEAD~1
```

---

### 5. Token budget habits

1. **Map before reading.** `repo-map.md` + `repo-files.md` search answers "where" in one call.
2. **Read windows, not files.** Use offsets/limits; widen only if the window cuts a function.
3. **Don't re-read** a file you already have in context unless it changed (check `git status`/`git diff`).
4. **Search narrowly**: exact names with `\b`, a single directory, `-List` for file lists, `Select -First N`.
5. **Trust the generated indexes for "where", trust the code for "what".** Verify a line before editing.
6. **Summaries for big outputs**: pipe long command output through `Select-Object -Last 30` or `grep`
   (gates print a lot; you need the pass/fail lines).
7. **Ask the user** for a path rather than scanning, if neither map nor a search finds it.
8. **Delegate broad sweeps** (if your tool has sub-agents) and keep only the conclusion.

---

### 6. Keeping the maps fresh

- `npm run docs:map` — regenerates `repo-map.md` and `repo-files.md` from the working tree (includes
  uncommitted new files). Takes ~1 s.
- `npm run docs:bundle` — runs `docs:map` first, then rebuilds `ALL-IN-ONE.md`.
- Run it at the end of any session that adds/moves files or changes `index.ts`/`hive.ts` handler
  layout (the end-of-session routine in `00-project-brief.md` already does, via `docs:bundle`).
- Generator: `tools/gen-repo-map.cjs`. To index another hot file, add one `methodIndex(...)` line.

---

# Part 5 — docs/build/repo-map.md

## Repo map — where things are (read this instead of scanning)

> **Generated by `tools/gen-repo-map.cjs` — do not edit.** Regenerate: `npm run docs:map`.
> Generated 2026-11-29 at commit `889827fa`.
> Line numbers drift as code changes — confirm with a search before editing.

### 1. Source directories

| Directory | Files | Lines |
|---|---:|---:|
| `src/core/` | 23 | 4,344 |
| `src/main/` | 132 | 45,968 |
| `src/preload/` | 3 | 1,965 |
| `src/renderer/src (root files)` | 2 | 788 |
| `src/renderer/src/api/` | 3 | 538 |
| `src/renderer/src/components/` | 163 | 31,925 |
| `src/renderer/src/design/` | 5 | 508 |
| `src/renderer/src/hooks/` | 14 | 3,282 |
| `src/renderer/src/i18n/` | 4 | 265 |
| `src/renderer/src/ide/` | 27 | 5,210 |
| `src/renderer/src/integrations/` | 1 | 174 |
| `src/renderer/src/markdown/` | 4 | 323 |
| `src/renderer/src/realtime/` | 9 | 2,549 |
| `src/renderer/src/scene/` | 26 | 7,549 |
| `src/renderer/src/store/` | 10 | 2,666 |
| `src/renderer/src/terminal/` | 4 | 224 |
| `src/server/` | 18 | 3,891 |
| `src/shared/` | 131 | 19,006 |

### 2. Biggest source files (never read these whole — use the indexes below)

| Lines | File |
|---:|---|
| 7652 | `src/main/index.ts` |
| 5594 | `src/main/hive.ts` |
| 2002 | `src/renderer/src/scene/office/OfficeFloor.tsx` |
| 1936 | `src/preload/cthApi.ts` |
| 1735 | `src/renderer/src/hooks/useHive.ts` |
| 1454 | `src/renderer/src/components/CommandCenterPanel.tsx` |
| 1445 | `src/renderer/src/components/terminalPool.ts` |
| 1435 | `src/renderer/src/store/store.ts` |
| 1392 | `src/renderer/src/ide/IdePanel.tsx` |
| 1346 | `src/main/config.ts` |
| 1284 | `src/renderer/src/components/SettingsModal.tsx` |
| 1251 | `src/renderer/src/components/AddAgentModal.tsx` |
| 1194 | `src/main/pty.ts` |
| 1166 | `src/renderer/src/components/FullscreenTerminal.tsx` |
| 1098 | `src/core/gitSafe.ts` |
| 1073 | `src/main/reflect.ts` |
| 1036 | `src/renderer/src/components/integrations/IntegrationsScreen.tsx` |
| 992 | `src/renderer/src/scene/office/Character.ts` |
| 972 | `src/main/git.ts` |
| 956 | `src/renderer/src/scene/office/portraitArt.ts` |

### 3. `src/main/index.ts` — IPC handlers by group (52 handlers)

Read a window around the lines (e.g. `Read offset=<first> limit=120`), never the whole file.

Groups are not contiguous: use each channel's own line.

| Group | Count | Channels (name:line) |
|---|---:|---|
| `ide` | 1 | dirty:1259 |
| `hire` | 1 | openFile:4137 |
| `appMenu` | 1 | popup:4471 |
| `window` | 3 | controls:4480 getVisibility:5415 newFloor:5430 |
| `pty` | 1 | sleepScreen:4788 |
| `analytics` | 1 | messageSent:4936 |
| `app` | 9 | copyToClipboard:4946 readClipboard:4951 readClipboardSync:4962 confirmClose:5421 cancelClose:5424 resetAll:5436 setNotifications:5522 openExternal:5530 setLoginItem:5539 |
| `dialog` | 2 | chooseFolder:4971 attachFiles:5350 |
| `graphics` | 3 | status:5020 setMode:5021 restart:5028 |
| `roster` | 1 | readSync:5175 |
| `config` | 1 | homeSync:5176 |
| `kg` | 1 | addFiles:5324 |
| `clipboard` | 1 | saveImage:5362 |
| `slack` | 8 | start:5545 stop:5561 status:5568 test:5572 history:5584 replyScriptPath:5596 reply:5599 setConfig:5630 |
| `webhooks` | 6 | list:5738 save:5742 delete:5761 generateSecret:5772 status:5800 retry:5811 |
| `telegram` | 1 | setWebhook:5777 |
| `triggerHistory` | 3 | list:5819 clear:5820 decide:5838 |
| `webhook` | 5 | start:5884 stop:5885 status:5887 generateSecret:5890 setConfig:5896 |
| `realtime` | 3 | setSessionLive:6088 drainCompletions:6093 waitFor:6094 |

#### Top-level functions in `src/main/index.ts`

`launchEnvReady:306` `runCodexDaemonCommand:324` `enableCodexRemoteForSpawn:374` `sendCliMissing:519` `codexAllowedFolders:545` `sendCodexHeld:551` `endCodexHold:556` `codexWaitingList:568` `holdForCodexFolders:577` `probeCodexFolders:585` `commitCodexHold:603` `watchSignIn:630` `endCliSetup:648` `runLoginStep:658` `startAgentAfterSetup:686` `openManualSetup:713` `closeLoginModal:756` `sendCliSetup:761` `standingGoalFromRoster:825` `handoffPathFor:913` `switchFactsFor:917` `switchLeftToWindow:928` `inboxWakeFor:937` `loginPastOnHook:956` `codexSizeHandoffFor:973` `runCodexSizeBeat:984` `clearRequestsDir:1008` `askedHandoffFor:1014` `runClearRequests:1025` `compactRequestsDir:1089` `runCompactRequests:1093` `lastSessionPathFor:1157` `lastSessionKept:1161` `saveLastSession:1166` `codexMemoryOn:1179` `reflectSettings:1193` `confirmLosingIdeEdits:1264` `agentSecretsRequest:1395` `teardownPty:1453` `recordWorkerTeardown:1610` `notifyWorkerHistoryUpdated:1625` `informGod:1634` `informTempAsker:1652` `noteCloneSource:1668` `finalizeWorkerWorktree:1692` `workerScratchDir:1774` `removeWorkerScratch:1782` `reportTempEndedByItself:1803` `syncKeepAwake:2035` `clearMissionTimers:2071` `syncMissions:2081` `queueMissionTemp:2088` `fireMission:2103` `startAutomationArming:2151` `stopAutomationArming:2163` `contextRule:2192` `emitContextTrigger:2206` `clearContextTimers:2219` `syncContextTriggers:2226` `captureBootGate:2250` `markStoppedAtBoot:2278` `ensureDefaultMissions:2301` `isFloorQuiet:2390` `lastCoordinationAt:2414` `lastWorkAt:2454` `ptyForAgent:2470` `looksStuck:2478` `buildHeartbeatDigest:2493` `godActionableInboxCount:2532` `reengageGod:2547` `breakerToast:2553` `stopUncounted:2561` `runBreakerBeat:2569` `writeFleetSnapshot:2696` `armHeartbeat:2707` `liveWebContents:2743` `allLiveWebContents:2757` `buildAutonomousRequestProtocol:2813` `slackReplyScriptPath:2846` `secretScriptPath:2856` `skillsResourceDir:2866` `slackReplyConfigPath:2872` `slackDoneNotifiedPath:2878` `slackFilesDir:2883` `loadSlackDoneNotified:2887` `persistSlackDoneNotified:2895` `slackDoneSummary:2912` `pollSlackDoneTasks:2922` `startSlackDoneObserver:2982` `stopSlackDoneObserver:2990` `startSlackServer:2999` `startSlackReplyServer:3047` `stopSlackServer:3072` `slackPollStatePath:3094` `onSlackTransportMessage:3102` `slackSideContext:3181` `resolveSlackTempCwd:3214` `cloneableAgentIds:3243` `inboundTempCwd:3253` `queueTempFor:3265` `slackInboundDeps:3269` `slackReadiness:3312` `slackLog:3331` `startSlackIngestion:3341` `startSlackWay:3354` `stopSlackIngestion:3402` `stopSlackWays:3409` `slackStatusNow:3420` `slackTestNow:3462` `enabledWebhookEndpoints:3538` `hashWebhookToken:3545` `heldTokens:3560` `persistHeldTokens:3570` `pruneHeldTokens:3577` `heldTokenHashFor:3589` `notifyTriggerHistoryUpdated:3596` `dispatchWebhookWork:3612` `logWebhookCall:3709` `logWebhookTaken:3715` `handleWebhookMessage:3738` `lookupWebhookStatus:3790` `seedWebhookOutbound:3838` `pollWebhookDoneTasks:3848` `startWebhookDoneObserver:3888` `stopWebhookDoneObserver:3897` `startWebhookServer:3907` `reconcileWebhookServer:3961` `webhookEndpointUrls:3974` `stopWebhookServer:3984` `clampBounds:4001` `debounce:4018` `floorCascade:4025` `deliverHire:4047` `handleHireLink:4061` `handleDeepLink:4075` `officeTitle:4163` `applyOfficeLabel:4166` `windowFrame:4203` `hideMenuRow:4209` `createWindow:4216` `mainWindowTerminals:4437` `stopMainWindowTerminals:4451` `installAppMenu:4494` `spawnFailReason:4551` `claudeHookTransport:4563` `spawnAgentCore:4585` `keepDemandScreen:4589` `wakeDemand:4651` `demandBeat:4656` `startAgent:4666` `submitPtyRequest:4837` `graphicsStatusView:5015` `updateLocalConfig:5041` `changeLocalHome:5076` `worktreeAdminContext:5266` `teardownAndQuit:5385` `storeMissions:5506` `notifySlackHistoryUpdated:5585` `writeSlackConfig:5633` `connectionSnapshot:5701` `startConnectionRequests:5722` `storeWebhooks:5747` `upsertLegacyWebhookTrigger:5918` `spawnRequestsDir:6169` `tempQueues:6181` `tempIdFiled:6196` `tempsStartedBy:6206` `archiveRequest:6216` `workerSignaledDone:6242` `slackAboutOf:6275` `liveSlackThreadOwner:6286` `spawnRequestOrigin:6298` `spawnRequestId:6307` `cloneSourceOf:6316` `sendWaitingInboundToOrchestrator:6332` `hasInboundFallback:6352` `sendInboundFallback:6362` `processSpawnRequest:6401` `workerTokensUsed:6674` `gcPreservedWorktrees:6693` `ephemeralWorkerTick:6744` `startEphemeralWorkerWatcher:6917` `stopEphemeralWorkerWatcher:6924` `bootstrapHiveServices:7047` `nudgeWorker:7185` `runWorkerWakeBeat:7230` `armAlwaysOnBeats:7323` `healthCheckPtys:7362` `onSystemResume:7399`

### 4. `src/main/hive.ts` — types, functions and HiveManager methods (name:line)

`type MessageAct:104` `type SettledInbox:107` `type HiveMessage:119` `type VoiceMessage:143` `type HumanQA:165` `type HumanQARef:186` `type HumanQAChange:189` `type HiveTask:191` `type AgentMeta:222` `type RegistryAgent:236` `type Registry:285` `type SpawnInjection:294` `freezeDeep():317` `stamp():326` `shortRand():330` `isSafeMessageId():338` `ensureMineIgnore():364` `repairLiteralLineBreaksInJsonStrings():386` `readGrokConfigToml():436` `hookWrapperSafe():449` `hookWrapperBody():455` `hookWrapperTargets():461` `shimBundleHash():466` `pruneCrashLogs():479` `type VoiceMessagesOptions:488` `runToEnd():495` `runInSlices():504` `gitDirsOf():524` `gitWorkTreeWritableDirs():558` `inGitWorkTree():572` `userDataDeny():590` `isoTimeOrNull():613` `type HiveManager:619` `integrityIssues:664` `damagedPath:671` `setOtelEndpoint:684` `emitDegraded:690` `degraded:695` `takeDegraded:701` `otelEndpoint:705` `setRuntimeInfo:720` `runtimeInfo:723` `setOrchestratorMaySpawn:733` `orchestratorMaySpawn:736` `setIntegrationsNow:747` `setUsageLimits:756` `limitsLine:761` `setTicketPrefix:775` `ticketMeta:779` `archivedTasks:784` `writeLedger:795` `livePath:804` `keyAgentTasks:817` `root:844` `enabled:848` `agentDir:851` `inboxPath:857` `sockPath:868` `hookBinDir:879` `shimPath:882` `proxyShimPath:889` `nodeLauncherPath:923` `posixLauncherPath:933` `systemNode:951` `refreshNodeLauncher:976` `writeNodeLauncher:983` `nodeLauncher:1006` `nodeCommand:1020` `writeBrokerTools:1054` `runtimeBinDir:1079` `writeRuntimeShims:1086` `writeMempalaceShim:1116` `writeMemoryGateShim:1140` `nodeRun:1152` `nodeRunSh:1167` `nodeRunWindowsHook:1190` `shortenForShell:1214` `windowsHookLine:1252` `writeHookWrapper:1274` `reportHookLine:1299` `takeHookLineNotice:1318` `sweepHookWrappers:1330` `setSharedBinDir:1361` `setSecretHelperPath:1369` `nodeLauncherText:1376` `installSharedShim:1391` `refreshGeneratedDocs:1429` `ensureHive:1438` `cwdValidity:1527` `ensureAgent:1547` `patchAgentRole:1926` `setSleeping:1955` `setDemandWake:1967` `setArchived:1969` `setStopped:1989` `noteEndedOnItsOwn:2012` `migrateArchivedMeaning:2037` `settleInbox:2081` `setAgentHold:2136` `renameAgent:2169` `recordSession:2217` `lastSession:2237` `resumeCandidates:2243` `isRefusedSession:2250` `refuseSession:2260` `sandboxWritableDirs:2287` `hookSettings:2295` `buildDefaultMcpServers:2410` `copyBundledSkills:2453` `startProxyBridgeWithRetry:2482` `startProxyBridge:2497` `stopProxyBridge:2553` `stopAllProxyBridges:2561` `memoryNoticeDue:2569` `identityText:2576` `sessionIdentity:2591` `injectedPrompt:2620` `normalize:2802` `deliver:2834` `bounceToGod:2853` `send:2865` `routeMessage:2872` `setQuietDone:2995` `isQuietDone:2998` `setFounderTurn:3006` `isFounderTurn:3009` `setTerminalUp:3016` `hasNoSession:3020` `emitMessage:3027` `emitTerminalHandoff:3043` `startRouter:3070` `stopRouter:3076` `routeOnce:3080` `registry:3153` `board:3168` `tasks:3180` `tasksSince:3187` `ledgerNow:3192` `tasksArchive:3220` `applyTaskHygiene:3230` `appendBoardArchive:3256` `hygieneState:3269` `setHygieneState:3275` `writeTasks:3298` `readLedgerForWrite:3324` `addTask:3342` `patchTask:3352` `patchTasks:3372` `answerQuestions:3401` `deleteTask:3449` `memory:3458` `hasMemory:3468` `memoryIndexRows:3482` `inbox:3510` `voiceMessages:3530` `warmMailboxes:3536` `inboxBacklog:3609` `installAgyHooks:3626` `repairAgyHooks:3678` `installGeminiHooks:3693` `installCodexHooks:3746` `exposeCodexDataDirs:3867` `moveCodexDataDir:3874` `exposeCodexDataDir:3884` `removeExposedCodexData:3945` `installPiHooks:3986` `installOpenCodePlugin:4023` `installCrushConfig:4077` `installGrokHooks:4116` `writeFleetSnapshot:4157` `isGod:4164` `rosterContext:4194` `logTail:4272` `listMessages:4286` `recordAgentExit:4360` `appendLog:4410` `appendCostLedger:4433` `writeJson:4460` `authorityShape:4464` `atomicWriteJson:4471` `gitInitSync:4510` `prepareRepo:4576` `commit:4614` `flushCommits:4625` `waitCommitQueue:4631` `scanCommitsAtStart:4642` `drainCommitsForQuit:4650` `dropCommits:4657` `clearStaleLock:4661` `renderCommandsMd():4684` `setTimeout:5003` `hookFrameBytes():5020` `fitFrame():5035` `fitFrame:5091` `post():5143` `firstDefined():5152` `piField():5155` `piToolName():5158` `piToolInput():5162` `piToolPayload():5165` `register():5172` `post():5202` `trimSlash():5260` `ctxSize():5263` `emit():5273` `fitFrame:5274` `armStop():5283` `cancelStop():5291` `safeArgs():5293` `parseAndEmit():5300` `cancelStop:5410` `fitFrame:5492` `fitFrame:5568`

### 5. `src/main/pty.ts` — PtyManager (name:line)

`withHiveRuntimeFallback():25` `type PtyExitInfo:49` `type SpawnOptions:100` `buildCmdCommandLine():160` `type NpmShimTarget:175` `parseNpmCmdShim():247` `validCell():358` `dropPendingPtyWrites():383` `forceClosePty():416` `type PtyManager:430` `attachWebContents:468` `setLedger:474` `forgetPid:478` `countByOwner:484` `killByOwner:493` `reapDeadSessions:518` `setExitHandler:551` `setDataHook:561` `queueOutput:574` `flushOutput:585` `dropOutput:594` `safeSend:603` `childEnv:619` `forgetLookups:630` `isCommandAvailable:635` `commandPath:643` `resolveCommand:662` `resolveCommandUncached:675` `resolveWindowsShimSpawn:740` `spawn:782` `write:995` `gridFor:1008` `wantedGrid:1015` `resize:1024` `redraw:1055` `kill:1081` `list:1102` `info:1116` `sendToOwner:1124` `tail:1138` `lastOutputAt:1143` `idleFor:1149` `killAll:1168`

### 6. `src/core/hookServer.ts` — HookServer (name:line)

`type HookSocketHealth:81` `type HookUsageEvent:121` `type HookServer:125` `setUsageObserver:216` `setFactsObserver:224` `setRateLimitsObserver:230` `start:233` `health:239` `ensureListening:259` `bind:285` `fail:352` `serve:375` `probe:415` `detach:445` `stop:462` `startHttp:478` `httpEndpoint:496` `stopHttp:501` `httpTokenOk:507` `onHttp:515` `transcriptPath:568` `contextFor:574` `handle:578` `notify:881` `setNotifier:892` `emitControl:898` `steerLanded:904` `emit:909`

### 7. `src/main/config.ts` — config read/write (name:line)

`type ScheduledMission:39` `type CircuitBreakerConfig:158` `type KnowledgeGraphConfig:177` `type HarnessConfig:184` `configPath():619` `configFileStamp():628` `withTriggerDefaults():652` `withResponseStyleDefault():698` `withOpus55Default():720` `migrateOpus55Default():726` `migrateTempsOnV053():741` `migrateTriggersV1():772` `withCompactBarV056():827` `migrateCompactBarV056():838` `configIntegrityIssues():868` `readConfig:869` `configDamagedPath():874` `readConfig:875` `readWhole():879` `readConfig():918` `normalizeStoredHomes():930` `probeHive():946` `pruneRecentHivesOnDisk():959` `writeConfig:964` `onConfigWritten():976` `persistConfig():981` `mkdirSync:991` `writeConfig():1019` `setGraphicsMode():1061` `allowCodexLayerFolders():1068` `withdrawCodexLayerFolder():1077` `setAgentTokenCap():1086` `setAgentMcp():1104` `setAgentSkillOff():1118` `setAgentCodexMemory():1130` `setAgentCustomMcp():1143` `saveAvatar():1155` `deleteAvatar():1180` `sanitizeAvatars():1188` `resetConfig():1201` `persistConfig:1203` `type RoleHint:1220` `modelForRole():1231` `ensureHarnessHome():1249` `ensureClaudeGlobalPermissions():1266` `ensureClaudeProjectTrust():1297` `ensureClaudePermissionsAccepted():1337` `ensureClaudeGlobalPermissions:1342`

### 8. `src/preload/index.ts` — the IPC contract

1 invoke/send channels, 0 fixed event channels (plus templated ones like `pty:data:${id}`).
Find a method: `Select-String src/preload/index.ts -Pattern "^\s+<methodName>\s*[:(]"`.

### 9. Web server REST routes (59)

| Method | Path | Where |
|---|---|---|
| GET | `/api/config` | src/server/routes.ts:80 |
| PATCH | `/api/config` | src/server/routes.ts:82 |
| POST | `/api/config/harness-home` | src/server/routes.ts:107 |
| GET | `/api/office/status` | src/server/routes.ts:123 |
| POST | `/api/config/folder-state` | src/server/routes.ts:127 |
| GET | `/api/providers` | src/server/routes.ts:140 |
| GET | `/api/pty/list` | src/server/routes.ts:152 |
| POST | `/api/pty/write` | src/server/routes.ts:156 |
| POST | `/api/pty/resize` | src/server/routes.ts:161 |
| POST | `/api/pty/kill` | src/server/routes.ts:166 |
| POST | `/api/pty/spawn` | src/server/routes.ts:171 |
| POST | `/api/pty/redraw` | src/server/routes.ts:184 |
| GET | `/api/pty/:id/scrollback` | src/server/routes.ts:189 |
| GET | `/api/hive/registry` | src/server/routes.ts:199 |
| GET | `/api/hive/tasks` | src/server/routes.ts:203 |
| GET | `/api/hive/board` | src/server/routes.ts:207 |
| GET | `/api/hive/log` | src/server/routes.ts:211 |
| GET | `/api/hive/messages/:agentId` | src/server/routes.ts:216 |
| GET | `/api/hive/memory/:agentId` | src/server/routes.ts:220 |
| POST | `/api/hive/dispatch` | src/server/routes.ts:224 |
| POST | `/api/hive/task` | src/server/routes.ts:237 |
| PATCH | `/api/hive/task/:taskId` | src/server/routes.ts:253 |
| DELETE | `/api/hive/task/:taskId` | src/server/routes.ts:269 |
| POST | `/api/hive/agent/:agentId/role` | src/server/routes.ts:273 |
| POST | `/api/hive/agent/:agentId/rename` | src/server/routes.ts:278 |
| POST | `/api/hive/agent/:agentId/hold` | src/server/routes.ts:283 |
| GET | `/api/memory/status` | src/server/routes.ts:294 |
| POST | `/api/memory/search` | src/server/routes.ts:298 |
| GET | `/api/knowledge/status` | src/server/routes.ts:309 |
| POST | `/api/knowledge/search` | src/server/routes.ts:313 |
| GET | `/api/knowledge/docs` | src/server/routes.ts:326 |
| POST | `/api/knowledge/ingest-text` | src/server/routes.ts:330 |
| POST | `/api/knowledge/ingest-file` | src/server/routes.ts:335 |
| DELETE | `/api/knowledge/doc/:docId` | src/server/routes.ts:340 |
| GET | `/api/telemetry/snapshot` | src/server/routes.ts:350 |
| GET | `/api/telemetry/spans/:agentId` | src/server/routes.ts:354 |
| GET | `/api/observability/activity` | src/server/routes.ts:364 |
| GET | `/api/observability/tasks/:taskId/trace` | src/server/routes.ts:374 |
| GET | `/api/observability/communications` | src/server/routes.ts:378 |
| GET | `/api/observability/failures` | src/server/routes.ts:382 |
| GET | `/api/observability/usage` | src/server/routes.ts:386 |
| GET | `/api/agents/templates` | src/server/routes.ts:396 |
| POST | `/api/agents/templates` | src/server/routes.ts:400 |
| DELETE | `/api/agents/templates/:id` | src/server/routes.ts:404 |
| GET | `/api/orchestration/graph` | src/server/routes.ts:408 |
| POST | `/api/orchestration/task/:taskId/retry` | src/server/routes.ts:412 |
| POST | `/api/orchestration/task/:taskId/request-approval` | src/server/routes.ts:428 |
| POST | `/api/orchestration/task/:taskId/approval` | src/server/routes.ts:436 |
| POST | `/api/git/status` | src/server/routes.ts:464 |
| POST | `/api/git/log` | src/server/routes.ts:470 |
| POST | `/api/git/branches` | src/server/routes.ts:476 |
| POST | `/api/git/diff` | src/server/routes.ts:482 |
| POST | `/api/fs/list` | src/server/routes.ts:499 |
| POST | `/api/fs/read` | src/server/routes.ts:505 |
| POST | `/api/fs/write` | src/server/routes.ts:511 |
| POST | `/api/fs/search` | src/server/routes.ts:517 |
| GET | `/api/db/command-history` | src/server/routes.ts:529 |
| POST | `/api/db/command-history` | src/server/routes.ts:535 |
| GET | `/api/version` | src/server/index.ts:789 |

### 10. Tests

- 120 unit test files: `test/*.test.cjs` (gate: `npm run test:baseline`). Find tests for a module: `Select-String test/*.cjs -Pattern "<module>" -List`.
- 13 server test files: `test/server-agent-spawn.test.mjs`, `test/server-api.test.mjs`, `test/server-data.test.mjs`, `test/server-files-config.test.mjs`, `test/server-hive.test.mjs`, `test/server-inbound-standins.test.mjs`, `test/server-integrations.test.mjs`, `test/server-observability-persist.test.mjs`, `test/server-onboarding.test.mjs`, `test/server-pty.test.mjs`, `test/server-security.test.mjs`, `test/server-static.test.mjs`, `test/server-uploads.test.mjs` (`npm run test:server`, filter with `MD_TEST_FILTER`).

---

# Part 6 — docs/build/01-setup-and-gates.md

## 01 — Setup, Safe Installs and Gates

Use this on a new machine, after moving the repo, or whenever an LLM will run commands.

---

### 1. Requirements

| Tool | Version | Check |
|---|---|---|
| Windows 11 (also works on macOS/Linux with shell changes) | — | — |
| Node.js | 22.5+ (tested on 24.19) | `node -v` |
| npm | 10+ (tested on 12.0) | `npm -v` |
| Git for Windows | 2.40+ | `git --version` (open a **new** terminal after installing) |
| C/C++ build tools | VS Build Tools ("Desktop development with C++") | needed only if an Electron `better-sqlite3` prebuild is unavailable |
| Optional: Windows Developer Mode | — | lets 13 symlink unit tests run |

---

### 2. Installing packages safely

The project's `postinstall` rebuilds only `better-sqlite3` for Electron. `node-pty` uses a Node-API
prebuild that works under both runtimes; the web server uses built-in `node:sqlite` on Node 22.5+.
The Electron rebuild may require C++ build tools if no matching prebuild is available. One dependency
(`@electron/node-gyp`) is fetched from GitHub over SSH, and npm 12 refuses git dependencies by default.

PowerShell, from the repo root:

```powershell
$env:GIT_CONFIG_COUNT='2'
$env:GIT_CONFIG_KEY_0='url.https://github.com/.insteadOf'; $env:GIT_CONFIG_VALUE_0='ssh://git@github.com/'
$env:GIT_CONFIG_KEY_1='url.https://github.com/.insteadOf'; $env:GIT_CONFIG_VALUE_1='git@github.com:'

# install what package.json already lists (runs selective postinstall):
npm install --no-audit --no-fund --allow-git=all

# add a new package (always save it, or the next install deletes it):
npm install --save-dev --no-audit --no-fund --allow-git=all <package>
```

After an install, confirm the web server's native module still loads:

```powershell
node -e "require('node-pty'); console.log('node-pty OK under Node')"
```

The server uses built-in `node:sqlite`; do not use `npm rebuild node-pty` because its shared Node-API prebuild already works in both runtimes.

**Fresh clone only** (no `node_modules` yet): run the normal install above so postinstall prepares
`better-sqlite3` for Electron, and fetch the Electron binary with `node node_modules/electron/install.js`
if npm did not download it.
Vite for the web UI lives in `.tools/node_modules` (`cd .tools; npm install vite@5 @vitejs/plugin-react@4`
if it's missing).

---

### 3. Moving the repo out of OneDrive (one time, user)

OneDrive sync locks files during installs and builds. Close VS Code and all servers, then:

```powershell
New-Item -ItemType Directory -Force C:\dev
robocopy "$env:USERPROFILE\OneDrive\Documents\munder-difflin-main\munder-difflin-main" C:\dev\munder-difflin /E /MOVE /R:1 /W:1
cd C:\dev\munder-difflin
git status                                   # should be clean
npm run typecheck:server; npm run test:server # should pass from the new location
```

Move `node_modules` and `.tools` too (don't exclude them) — reinstalling reruns the selective native
setup. If robocopy reports locked files, pause OneDrive sync and run it again.

---

### 4. Gates — every step must pass all of these

```powershell
npm run typecheck            # 1. Electron (node + web) type check
npm run typecheck:server     # 2. Server type check
npm run test:baseline        # 3. Unit tests: no NEW failures vs test/baseline-failures.txt
npm run test:server          # 4. Server tests (temp data dir, random port)
npm run build                # 5. Electron production build compiles
```

Plus `npm run build:web` from step 5 onward.

Server-test options (PowerShell: `$env:NAME='value'` before the command):
- `MD_TEST_FILTER=hive` — run only `test/server-*hive*.test.mjs`.
- `MD_SHOW_SERVER_LOG=1` — print the server's log even when tests pass (it's always printed on failure).

| Gate | Pass looks like |
|---|---|
| typecheck / typecheck:server | exit code 0, no `error TS` lines |
| test:baseline | `OK: no new failures.` (it also lists tests that started passing) |
| test:server | `ℹ fail 0` |
| build | `✓ built in …` three times, exit code 0 |

About the unit tests: `npm run test:focused` always shows ~97 failures. They are upstream problems
(stale tests) and Windows symlink permissions — proven identical with and without the web-port
changes. `test:baseline` ignores exactly those. If your change makes one of them pass, the script says
so; run `npm run test:baseline:update` and note it in the progress log. **Never** run `--update` to
hide a new failure.

---

### 5. Running the web app by hand

```powershell
Get-NetTCPConnection -LocalPort 3001,3000 -State Listen   # stop old servers first if listed
$env:MD_DATA_DIR = "$env:TEMP\md-manual-test"             # throwaway data
npm run dev:web
```

The server prints a URL like `http://localhost:3000/?token=…`. Open it in the browser. The token is
stored for the tab and removed from the address bar.

**Never** run `npm run dev` (Electron) against the default profile. The selective postinstall prepares Electron's SQLite binding without changing the server's Node path.
Use a separate profile for Electron checks, as specified by the relevant step.

---

### 6. Git habits

- Start each step on a branch: `git switch -c web/step-<n>`.
- Commit after each sub-step: `web: step <n.m> <summary>`.
- Never commit `.env`, `.api-token`, `.secret-key`, or anything from a data dir.
- To abandon a step: `git switch main; git branch -D web/step-<n>`.

---

# Part 7 — docs/build/02-verify-steps-0-2.md

## 02 — Verify Steps 0–2 (security + terminals)

**Goal:** confirm by hand that the finished work really works in a browser, and record it.
Automated tests already pass (17/17); this is the human/browser check they can't do.

**Who:** you, or an LLM that can drive a browser. About 20 minutes.
**Files to give an LLM:** `00-project-brief.md`, this file, `01-setup-and-gates.md`.

---

### 1. Start

```powershell
$env:MD_DATA_DIR = "$env:TEMP\md-verify"
npm run dev:web
```

Open the printed `http://localhost:3000/?token=…` URL in Chrome or Edge. Keep DevTools open
(Console + Network).

### 2. Security checks

| # | Do | Expected |
|---|---|---|
| S1 | Look at the address bar after load | `?token=` is gone |
| S2 | In a second terminal: `Invoke-WebRequest http://127.0.0.1:3001/api/config` | 401 |
| S3 | `Invoke-WebRequest http://127.0.0.1:3001/api/health` | 200 |
| S4 | `Invoke-WebRequest -Method Post http://127.0.0.1:3001/api/pty/list -ContentType text/plain -Body '{}' -Headers @{Authorization="Bearer $(Get-Content $env:MD_DATA_DIR\.api-token)"}` | 415 |
| S5 | Same as S2 but with the Bearer header and `-Headers @{Origin='https://evil.example'; Authorization=…}` | 403 |
| S6 | Network tab → the `/ws` request | Status 101; request has the token |
| S7 | Open `http://localhost:3000/` in a **private window** (no token) | API calls fail with 401; nothing sensitive shown |
| S8 | `Get-NetTCPConnection -LocalPort 3001 -State Listen` | LocalAddress is `127.0.0.1`, not `0.0.0.0` |
| S9 | Server console output | No token, key or secret printed except the one startup URL |

### 3. Terminal checks

Agents can't start yet (that's step 3), so use the API to spawn a plain shell:

```powershell
$t = Get-Content "$env:MD_DATA_DIR\.api-token"
$h = @{ Authorization = "Bearer $t" }
Invoke-RestMethod -Method Post http://127.0.0.1:3001/api/pty/spawn -Headers $h -ContentType application/json `
  -Body (@{ id='verify-1'; cwd=$env:TEMP; command='cmd.exe'; args=@(); cols=100; rows=30 } | ConvertTo-Json)
```

| # | Do | Expected |
|---|---|---|
| T1 | If the UI has a way to open terminal `verify-1`, open it; otherwise in DevTools console: `cth.onPtyData('verify-1', d => console.log(d))` then `cth.writePty('verify-1', 'echo hello\r')` | `hello` appears |
| T2 | Reload the page, subscribe again | Earlier output replayed (scrollback) |
| T3 | Close the tab 10 s, write `echo while-away\r` via API (`/api/pty/write`), reopen | `while-away` visible after replay |
| T4 | `Invoke-RestMethod http://127.0.0.1:3001/api/pty/verify-1/scrollback -Headers $h` | Contains `hello` |
| T5 | Kill: `/api/pty/kill` with `{ id: 'verify-1' }` | Exit event received (`pty:exit:verify-1`) |

### 4. Record

Add to `docs/build/progress.md`:
- §1 table: steps 1 and 2 → "Done (verified)" if all pass.
- §6 handoff note with the results table (S1–S9, T1–T5) and any failures.
- Also tick the matching items in `docs/build/qa-checklist.md` §1 and §5 for your test-run record.

Any failure → don't start step 3; fix it first (it's a step 1/2 bug).

---

# Part 8 — docs/build/step-3-office-engine.md

## Step 3 — Run the agent engine (the "office") on the web server

**Goal:** when the web server starts with a hive folder set, the office comes alive exactly like the
desktop app: messages route between agents, Michael (god) starts, schedulers run, the breaker and
control registry work.

**Today:** the server opens the hive but never starts it. All start-up logic lives inside
`src/main/index.ts` (Electron only), so in the browser nothing moves.

**Files to give an LLM:** `00-project-brief.md`, `progress.md`, this file,
`01-setup-and-gates.md`. Source it must read: `src/main/index.ts` (the line ranges below),
`src/server/index.ts`, `src/core/host.ts`, `src/main/electronHost.ts`, `src/server/webHost.ts`.

**Branch:** `git switch -c web/step-3`
**Size:** large. Do sub-steps in order; commit after each.

---

### Constraints for this step

- Electron behaviour must not change. Same calls, same order, same timing.
- The office must only use the **web** data dir and the hive the user chose in the web onboarding.
  Never the desktop app's data (decision D5).
- No IPC handlers move in this step (that's step 4). Only the **start-up sequence**.

---

### 3.1 Map the start-up sequence (read-only)

Read these places in `src/main/index.ts` and write an ordered list of everything that runs at
start-up, with line numbers:

| Lines (approx.) | What's there |
|---|---|
| 740–900 | Module-level singletons: `const hive = new HiveManager(officeHost)` (756), `const control = new ControlRegistry()` (759), `CodexUsageScheduler` (844), `AgyUsageScheduler` (856) |
| ~2045 | `createMissionScheduler({ … })` |
| 4185, 5119, 8213 | three `app.whenReady().then(…)` blocks |
| ~7780–7900 | main start: codex daemon sweep, `hive.scanCommitsAtStart()`, `hive.setDemandWake(wakeDemand)`, `hive.startRouter()` (7855), `startConnectionRequests()`, `startTaskHygiene(hive)` (7859), store caps |
| ~8193 | a **second** `hive.startRouter()` — find out when this path runs (hive switch / re-acquire?) |

For each item note: what it depends on (other singletons, `BrowserWindow`, `app`, `powerMonitor`,
`dialog`, `shell`, `liveWebContents()`), and whether it's Electron-only by nature (window/menu/tray/updater).

**Output:** put the list as a comment block at the top of the new file in 3.2.
**Commit:** none (or commit the comment with 3.2).

### 3.2 Extract `startOffice`

1. Create `src/main/office/startOffice.ts`:
   ```ts
   export interface OfficeDeps {
     host: OfficeHost;
     hive: HiveManager;
     ptyManager: PtyManager;
     control: ControlRegistry;
     breaker: CircuitBreaker;
     telemetry: TelemetryCollector;
     hookServer: HookServer;
     memory: MemoryManager;
     knowledge: KnowledgeManager;
     db: PersistStore;
     // add only what the moved code really needs
   }
   export interface OfficeHandle { stop(): Promise<void> }
   export function startOffice(deps: OfficeDeps): OfficeHandle
   ```
2. Move the start-up calls from 3.1 into it **in the same order**. Leave window/menu/tray/updater
   code in `index.ts`.
3. Anything that used `BrowserWindow`, `app`, `powerMonitor`, `shell`, `dialog` or
   `liveWebContents()` goes through `OfficeHost` instead. Add the minimum new methods to
   `src/core/host.ts`, implement them in `electronHost.ts` (same behaviour as before) and
   `webHost.ts` (broadcast over WS, or a sensible no-op with a log line).
4. `startOffice.ts` must not import `electron` (directly or indirectly). Check: it must compile
   under `npm run typecheck:server` once the server imports it.
5. `stop()` stops every timer/scheduler/router it started (look for `setInterval`, `setTimeout`
   handles and `stop*` methods).

### 3.3 Use it from Electron

- In `src/main/index.ts`, replace the moved block with a call to `startOffice(...)` at the
  original spot. Handle the second `startRouter()` path (8193) the same way it worked before.
- Gates must pass, especially `npm run test:baseline` (no new failures) and `npm run build`.
- Electron launch can't be checked on this machine without breaking the web server (see brief).
  Say so in the report; list what you checked instead (build, unit tests, careful diff review).

### 3.4 Use it from the server

In `src/server/index.ts`:
1. Create a real `ControlRegistry` and pass it to `HookServer` (replace the `undefined` with the
   `// control registry (TODO: wire later)` comment, ~line 124).
2. After hook server + telemetry are up: if `config.harnessHome` is set, call `startOffice(...)`.
3. If not set: start it when `POST /api/config/harness-home` succeeds (in `routes.ts`). Guard so it
   can only start once; a second call while running is a no-op with a log line. **Changing the hive
   while running is refused** (HTTP 409 on `PATCH /api/config`, `{ ok: false }` on harness-home) —
   the desktop app never switches hives in place either (it relaunches). Decision D10.
   Take the floor lock (`src/main/floorLock.ts`, pure Node) in `beforeGate`, with the server's data
   dir as identity; release it on shutdown.
4. `shutdown()`: `await office?.stop()` before `ptyManager.killAll()`.

### 3.5 Test

Create `test/server-hive.test.mjs` (it runs under `npm run test:server`):
1. Make a temp hive folder; `POST /api/config/harness-home` with it (send the token).
2. Find two agent ids from `GET /api/hive/registry` (or create them the way existing
   `test/hive-*.test.cjs` fixtures do — copy their message/agent shapes, don't invent new ones).
3. Write a message JSON into agent A's `outbox/`.
4. Within 10 s: the message appears in agent B's `inbox/` **exactly once**. Match by subject + sender:
   the router gives every routed message a new harness id (#566). Create `outbox/.sent/` like a real
   agent folder, or the router can't archive the draft and re-sends it every pass.
   Don't expect a "routed" git commit within seconds: `HiveCommitQueue` batches commits over a
   5-minute window (`HIVE_COMMIT_WINDOW_MS`).
5. `POST /api/config/harness-home` again with the same folder → no second office (check a log line
   or a status endpoint you add, e.g. `GET /api/office/status` → `{ running: true, root }`).

### 3.6 Manual check

```powershell
$env:MD_DATA_DIR = "$env:TEMP\md-step3"; npm run dev:web
```

Open the printed URL, complete onboarding with a **new temp folder**, then:
- Michael's desk appears; his terminal starts (needs at least one engine CLI installed and signed in).
- Send Michael a request from the UI → `inbox/` of god gets the message.
- Restart the server → office starts again on its own.

Many UI parts will still be blank — that's step 4. Only the engine is in scope here.

---

### Done when

- [ ] All gates pass (`01-setup-and-gates.md` §4).
- [ ] `test/server-hive.test.mjs` passes.
- [ ] Manual check above done and written in the handoff note.
- [ ] `progress.md` updated: step 3 status, any `OfficeHost` methods added (list them), handoff.
- [ ] Committed on `web/step-3`.

### Traps

- Module-level singletons in `index.ts` (e.g. `ptyToAgent`, `codexDaemons`) are used by both start-up
  code and IPC handlers. Don't duplicate them — move them into `OfficeDeps` or a small shared module
  that both sides import.
- Hook server sockets/ports: dev server and test server must not collide; `run-server-tests.cjs`
  already isolates `MD_DATA_DIR` and port — extend it if the office opens more ports.
- The desktop app "acquires the floor" (one app per hive): `index.ts:7786`
  `if (!acquireFloorAtBoot(floorGateDeps())) return;`, implemented in `src/main/floorGate.ts`, which
  is currently **excluded** from `tsconfig.server.json`. The web server must take the same lock before
  starting an office, so a hive held by the desktop app is never run twice. Make `floorGate.ts`
  Electron-free (or extract the lock logic) rather than skipping the check.

---

# Part 9 — docs/build/step-4-shared-ipc.md

## Step 4 — Shared IPC contract (every desktop feature callable from the browser)

**Goal:** the browser's `window.cth` exposes the same 427 methods as the desktop app, backed by the
same handler code, so every screen works in the browser.

**Today:** the browser bridge (`src/renderer/src/api/client.ts`) hand-maps ~82 methods; 135
methods the UI calls are missing and silently return `undefined`. The server has REST routes for a
fraction of the 221 Electron handlers.

**Approach (decided):** don't write 221 REST routes. Make the preload API transport-agnostic, give
the server an `ipcMain`-compatible registry over WebSocket, and move handler groups out of
`src/main/index.ts` into shared modules both sides register.

```
 window.cth = buildCthApi(transport)           src/preload/cthApi.ts     (new, shared, no electron import)
   ├─ Electron: transport = ipcRenderer        src/preload/index.ts      (thin wrapper)
   └─ Browser:  transport = WS transport       src/renderer/src/api/client.ts
                     │ invoke  → WS {id, method: channel, params: [args]}
                     │ events  ← WS {channel, payload: [args]}
                     ▼
 IpcRegistry (handle/on/removeHandler)         src/server/ipcRegistry.ts (new)
        ▲
 register<Group>(ipc, deps)                    src/main/ipc/<group>.ts   (new, shared)
   called by Electron main (with ipcMain) AND the server (with IpcRegistry)
```

**Files to give an LLM:** `00-project-brief.md`, `progress.md`, this file,
`01-setup-and-gates.md`. Source: `src/preload/index.ts`, `src/renderer/src/api/client.ts`,
`src/server/wsServer.ts`, `src/server/index.ts`, `src/main/office/startOffice.ts` (from step 3), and
for each sub-task the handler block in `src/main/index.ts` (find with
`Select-String src\main\index.ts -Pattern "ipcMain\.(handle|on)\('<prefix>:"`).

**Branch:** `git switch -c web/step-4` (or one branch per sub-task: `web/step-4.4.3`).
**Size:** very large. **One sub-task per LLM session.** Order: 4.1 → 4.2 → 4.3 → 4.5 → 4.4.x … → 4.6.

---

### 4.1 Transport-agnostic preload (one session)

1. Create `src/preload/cthApi.ts`:
   ```ts
   export interface CthTransport {
     invoke(channel: string, ...args: unknown[]): Promise<any>;
     send(channel: string, ...args: unknown[]): void;
     on(channel: string, listener: (event: unknown, ...args: any[]) => void): void;
     off(channel: string, listener: (event: unknown, ...args: any[]) => void): void;
     pathForFile?(file: File): string;
   }
   export function buildCthApi(t: CthTransport) { /* the former `api` object */ }
   export type CthApi = ReturnType<typeof buildCthApi>;
   ```
2. Move the `api` object from `src/preload/index.ts` into `buildCthApi`. Mechanical replacements
   only: `ipcRenderer.invoke` → `t.invoke`, `ipcRenderer.send` → `t.send`, `ipcRenderer.on` → `t.on`,
   `ipcRenderer.removeListener` → `t.off`, `webUtils.getPathForFile` → `t.pathForFile`. Keep every
   key, channel name and argument order identical. No behaviour changes.
3. `src/preload/index.ts` becomes ~10 lines: build with an `ipcRenderer`-backed transport and
   `contextBridge.exposeInMainWorld('cth', api)`.
4. `cthApi.ts` imports **types only** from `../main/*` / `../shared/*`, and nothing from `electron`.
5. Make sure the renderer can import it (add to `tsconfig.web.json` `include`, or move to `src/shared/`).
6. Gates. `npm run build` matters most here (the preload bundle).

### 4.2 Browser transport (one session)

In `src/renderer/src/api/client.ts`:
1. Keep the existing token handling (`?token=` → sessionStorage → Bearer/WS) and reconnect logic.
2. Implement `CthTransport` over the WebSocket:
   - `invoke(channel, ...args)` → RPC `{ id, method: channel, params: args }`; resolve/reject by id.
   - Queue RPCs while disconnected; flush on reconnect. 60 s timeout → reject with the channel name.
   - `on(channel, l)` → call `l({}, ...payload)` where payload is the array the server sends.
   - `send` → fire-and-forget RPC.
3. `window.cth = { ...buildCthApi(transport), ...webOverrides }`, where `webOverrides` holds the
   current browser-specific items (platform, clipboard, visibility, window chrome stubs) and the
   scrollback-aware `onPtyData`.
4. **Delete the catch-all Proxy.** An unknown method must be a TypeScript error / runtime error, never a
   silent `undefined`.
5. Until 4.4 is done most calls will reject with "unknown method" — that's expected and visible.

### 4.3 Server IPC registry (one session)

Create `src/server/ipcRegistry.ts`:

```ts
export type IpcEvt = { sender: PtyOwner; clientId: string };
export class IpcRegistry {
  constructor(ws: MdWebSocketServer) {}
  handle(channel: string, fn: (evt: IpcEvt, ...args: any[]) => unknown): void;   // → ws.handle
  on(channel: string, fn: (evt: IpcEvt, ...args: any[]) => void): void;          // fire-and-forget
  removeHandler(channel: string): void;
  channels(): string[];                                                          // for the coverage test
}
```

- WS `params` is an array → `fn(evt, ...params)`.
- `evt.sender = ws.ownerFor(clientId)` so handlers that reply with `evt.sender.send(...)` reach the
  right tab.
- **Always send event payloads as arrays.** Change `WsClientOwner.send` and `broadcastOwner().send` in
  `wsServer.ts` to `payload: args` (no `args.length === 1` special case) and update the client to
  spread. Re-check `pty:data:<id>` and scrollback still work (`test/server-pty.test.mjs`).
- Write `IpcLike` = the subset of `ipcMain` the handlers use (`handle`, `on`, `removeHandler`), so
  `register<Group>(ipc: IpcLike, deps)` accepts both.
- Create it in `src/server/index.ts` and pass it with `OfficeDeps` to every `register<Group>`.

### 4.5 Coverage guard test (do before 4.4, one session)

`test/ipc-coverage.test.cjs`:
1. Parse `src/preload/cthApi.ts` for every `t.invoke('<channel>'`, `t.send('<channel>'` (and template
   channels like `` `pty:data:${id}` `` → treat as prefix `pty:data:`).
2. Parse `src/main/ipc/*.ts` for `ipc.handle('<channel>'` / `ipc.on('<channel>'`.
3. List channels with no shared handler, minus `ELECTRON_ONLY` (allow-list for step 5) and minus a
   `NOT_YET_MOVED` list that starts with everything and **shrinks** in each 4.4 sub-task.
4. Fail if a channel is in neither list, or if a channel is listed but already handled (keeps the
   lists honest).

### 4.4 Move handler groups (12 sub-tasks, one per session)

For each group:
1. Create `src/main/ipc/<group>.ts` exporting `register<Group>(ipc: IpcLike, deps: OfficeDeps)`.
2. Move the handler block(s) verbatim from `src/main/index.ts`. Fix only what must change:
   - module-level state → `deps` (or a shared module both sides import),
   - `liveWebContents()?.send(...)` → `deps.host.emit(...)` or `evt.sender.send(...)`,
   - Electron APIs (`dialog`, `shell`, `BrowserWindow`) → `OfficeHost` method, or leave that handler
     in `index.ts` and put its channel in `ELECTRON_ONLY` for step 5.
3. Call `register<Group>(ipcMain, deps)` in `index.ts` where the block was; call
   `register<Group>(ipcRegistry, deps)` in the server.
4. Remove the group's channels from `NOT_YET_MOVED` in the coverage test.
5. Delete any now-duplicate hand-written entries in `client.ts`.
6. Gates + the browser smoke test below. Commit `web: step 4.4.<n> <group>`.

| Sub-task | Group(s) (handler count) | Browser smoke test |
|---|---|---|
| 4.4.1 | `pty:*` (16), `terminal:*` (2), `session:*` (1) | Hire an agent → its CLI starts in its terminal |
| 4.4.2 | `workers:*` (3), `hire:*` (2), `roster:*` (2), `floor:*` (1) | Worker list shows live agents; Stop works |
| 4.4.3 | `hive:*` (41) — split into two sessions if needed | Send Michael a request; answer an Ask me question |
| 4.4.4 | `control:*` (9) | Pause / resume / halt an agent; breaker state shows |
| 4.4.5 | `config:*` (11), `providerKey:*` (3), `customSecret:*` (3), `folder:*` (1) | Save an API key; reload; still set; never shown in full |
| 4.4.6 | CLI install/login/setup (in `pty`/`app`), `codex:*` (6) | Missing-CLI card → Install runs → login → agent starts |
| 4.4.7 | `skills:*` (5), `integrations:*` (10), MCP | Install a skill from the catalog |
| 4.4.8 | `git:*` (14), `worktrees:*` (4), `github:*` (2) | Git panel: status, diff, commit, checkout |
| 4.4.9 | `fs:*` (11), `ide:*` (1) | File tree: create, rename, edit, trash |
| 4.4.10 | `kg:*` (7), `telemetry:*` (4), `history:*` (3) | Knowledge search; cost panel; command history |
| 4.4.11 | `slack:*` (8), `telegram:*` (1), `webhooks:*`/`webhook:*` (11), `triggers:*` (2), `triggerHistory:*` (3), `missions:*` (2) | Create a schedule trigger 1 min ahead; it fires |
| 4.4.12 | `app:*` (10), `analytics:*`, `integrity:*`, `dev:*`, remaining | Settings → About shows version |
| (step 5) | `window:*`, `appMenu:*`, `graphics:*`, `dialog:*`, `realtime:*` | → `ELECTRON_ONLY` |

Security for moved handlers: every handler that takes a path (`fs`, `git`, `hive`) must keep the
existing path-containment checks. Never trust a `root` from the browser without the same checks the
desktop handler does.

### 4.6 Clean up (one session)

- `client.ts` contains only: transport, token/reconnect, `webOverrides`.
- REST routes in `routes.ts` that duplicate RPC channels: keep the ones used by `test/server-*.mjs`
  and the observability/orchestration/templates features; delete the rest (and update those tests
  to use RPC if needed).
- `NOT_YET_MOVED` is empty. `ELECTRON_ONLY` contains only step-5 channels.

---

### Done when

- [ ] Coverage test green; `NOT_YET_MOVED` empty.
- [ ] All gates pass.
- [ ] Every smoke test in the table done in the browser, results in the handoff notes.
- [ ] Browser console: no "unknown method" errors on Settings, Add agent, Command Center, file editor,
      git panel (except Electron-only items for step 5).
- [ ] QA checklist §3, §5–§7, §9–§13 tried; results recorded.
- [ ] `progress.md` updated after **every** sub-task.

### Traps

- `ipcRenderer.on` listeners receive `(event, ...args)`; keep that shape in the WS transport or every
  listener breaks by one argument.
- Some preload methods do work locally (no IPC). Keep them as-is in `cthApi.ts`.
- `sendSync` (if used anywhere) can't work over WS — list it and ask before changing behaviour.
- Handlers that assume a single window (`liveWebContents()`) need a decision: broadcast to all tabs or
  reply to the caller. Default: events → broadcast; replies → caller.

---

# Part 10 — docs/build/step-5-browser-replacements.md

## Step 5 — Browser replacements for desktop-only features

**Goal:** features that rely on Electron (native dialogs, file paths from drag-and-drop, window
controls, updater…) either work in the browser in a sensible way, or are cleanly hidden.

**Prerequisite:** step 4 done; the coverage test's `ELECTRON_ONLY` list is the to-do list for this step.

**Files to give an LLM:** `00-project-brief.md`, `progress.md`, this file,
`01-setup-and-gates.md`. Source: `src/preload/cthApi.ts`, `src/renderer/src/api/client.ts`,
`test/ipc-coverage.test.cjs`, and renderer components that call each method (find with
`Select-String -Path src\renderer\src -Recurse -Pattern "cth\.<method>"`).

**Branch:** `git switch -c web/step-5`

---

### 5.1 Platform flag

- Add `platformKind: 'electron' | 'web'` to the API (`'electron'` in `src/preload/index.ts`, `'web'`
  in `client.ts`).
- Add a small helper `isWeb()` in the renderer. Use it for every UI guard below.

### 5.2 Replacements

| Desktop API | Browser behaviour | Where |
|---|---|---|
| `chooseFolder`, `dialog:*` | New `components/FolderPicker.tsx` modal: starts at the user's home, lists folders through the existing fs list handler, breadcrumbs, "paste a path" field, Select/Cancel. Returns the same shape the desktop dialog returns. | renderer + override |
| `openExternal` | `window.open(url, '_blank', 'noopener,noreferrer')`. Allow only `http:`, `https:`, `mailto:`; refuse others with a toast. | override |
| `revealPath`, `openTerminalAt`, `skillsReveal`, `revealDamagedFile` | Server runs `explorer.exe /select,<path>` (Windows), `open -R` (macOS), `xdg-open <dir>` (Linux). Works because the server is on the same computer. Validate the path exists and is inside allowed roots. | server handler |
| `pathForFile`, `attachFiles`, `saveClipboardImage`, `importHireFiles`, `kgAddFiles` | New `POST /api/upload` (token required, JSON `{ name, base64 }` or multipart, size cap e.g. 25 MB, filename sanitised) → saves to `<dataDir>/uploads/<uuid>/<name>` → returns the absolute path. Client uploads first, then calls the normal method with that path. Clean uploads older than 7 days at start-up. | server + override |
| `readClipboardSync` | Can't be sync in a browser: return the last value cached by async `readClipboard`; update callers to prefer async where easy. | override |
| `windowChrome`, `confirmClose`, `cancelClose`, `onCloseRequested`, `setLoginItem`, `sleepScreen`, `graphicsRestart`, `setGraphicsMode`, `update*`, `appMenu:*` | Return `{ ok: false, reason: 'web' }`; hide the buttons/menus in web mode. | override + UI guards |
| `setNotifications`, notify events | Browser `Notification` API; ask permission on first enable; fall back to an in-app toast. | override |
| `onPowerResume` | Fire on `visibilitychange` → visible after > 60 s hidden, and on WS reconnect. | override |
| `realtime*` (voice) | Hide in web mode (deferred). | UI guard |

### 5.3 UI guards

For each hidden item, find its button/menu in `src/renderer/src` and wrap it with `!isWeb()`.
Don't change Electron behaviour. Don't delete anything.

### 5.4 Tests

- `test/server-upload.test.mjs`: upload works with token; 401 without; oversize rejected; `../` in the
  name can't escape the uploads folder.
- `test/server-reveal.test.mjs`: path outside allowed roots refused (don't actually open Explorer in
  tests — inject the opener so the test can check the call).
- Coverage test: `ELECTRON_ONLY` now contains only the hidden items, each with a one-line reason.

### 5.5 Manual check (browser)

Folder picker in onboarding; drag a file onto an agent; paste an image; open an external link; reveal
a file; notifications on; window controls hidden. Console clean on Settings, Add agent, Command
Center, file editor, git panel.

---

### Done when

- [ ] All gates pass (plus `npm run build:web`).
- [ ] Tests above pass.
- [ ] QA checklist §14 passes; results recorded.
- [ ] `progress.md` updated.

### Traps

- Upload = a new way for a web page to write files. Keep it behind the token, JSON/multipart only,
  size cap, fixed destination folder, sanitised names. Never let the client choose the destination.
- `openExternal` with `javascript:` or `file:` URLs must be refused.

---

# Part 11 — docs/build/step-6-orchestration-observability.md

## Step 6 — Fix and finish orchestration + observability

**Goal:** the new orchestration graph and observability dashboard show correct data from real
hive tasks, approvals and retry limits really hold work back (decision D6), and observability
history survives a restart.

**Can start:** 6.1 and 6.3 after step 3. 6.2 after step 4.4.3 (hive handlers moved).

**Files to give an LLM:** `00-project-brief.md`, `progress.md`, this file,
`01-setup-and-gates.md`. Source: `src/server/orchestration.ts`, `src/server/observability.ts`,
`src/server/routes.ts` (task + orchestration routes), `src/main/hive.ts` (`HiveTask` ~line 195,
`patchTask` ~line 3352), `src/main/db.ts` (`PersistStore`),
`src/renderer/src/components/ObservabilityDashboard.tsx`.

**Branch:** `git switch -c web/step-6`

---

### Known bugs to fix

| ID | Bug | Where |
|---|---|---|
| C1 | Uses statuses `pending`/`in_progress`/`running`/`failed` and field `owner`; the real task uses `todo`/`doing`/`blocked`/`done` and `assignee`. Result: every workload shows "unassigned"; `retryHiveTask` writes `status: 'pending'`, an invalid status that drops the card off the board. | `orchestration.ts`, `routes.ts` task observability calls (`agentId: task.owner`, `patch.owner`) |
| C2 | `retries`, `maxRetries`, `approvalRequired`, `approvalStatus` are stored on the card but nothing reads them. | whole feature |
| — | Observability is memory-only (2,000 events), lost on restart. | `observability.ts` |

---

### 6.1 Align with the real task schema (one session)

**First ask the user:** "Should tasks get a `failed` status, or should a failed task be `blocked` with
a note?" Record the answer as a decision in the progress log. Default if no answer: `blocked` + note
(no schema change).

1. Use the `HiveTask` type everywhere in `orchestration.ts` (no `any`).
2. Status mapping: `todo` = waiting, `doing` = in progress, `blocked`, `done`.
3. Workloads keyed on `assignee ?? 'unassigned'`; counts: todo / doing / blocked / done (+ failed if added).
4. `ready` = `status === 'todo'` and every `dependsOn` task is `done` and not waiting for approval.
5. `retryHiveTask` → `status: 'todo'`, `retries + 1`.
6. `routes.ts`: observability `agentId` uses `assignee`.
7. If the user chose a `failed` status: update `HiveTask` in `hive.ts`, the board UI column/badge, and
   `test/hive-task-mutation.test.cjs` expectations — **only** with that explicit OK.
8. Unit tests `test/orchestration.test.cjs` with an in-memory hive stub: cycle detection, ready
   calculation, workloads by assignee, retry sets `todo`, retry limit refused.

### 6.2 Enforce approvals and retry limits (one session, after 4.4.3)

Use the existing "Ask me" flow; don't build a second approval UI.

1. **Requesting approval:** setting `approvalRequired: true` on a card puts it in `blocked` and appends
   a `humanQA` entry `{ q: 'Approve "<title>"?', askedAt: <iso> }`. `HumanQA` (`hive.ts:165`) has
   no `kind` field and adding one is a schema change (ask first). It does support choices (see the
   fields after `from`) — prefer offering "Approve" / "Reject" as choices so the existing Ask me UI
   shows buttons.
2. **Approving** (from Ask me or `POST /api/orchestration/task/:id/approval`): fill the answer, set
   `approvalStatus: 'approved'`, status `todo`. **Rejecting:** answer, `approvalStatus: 'rejected'`,
   stays `blocked` with a note.
3. **Router / god:** find where tasks get picked up or re-queued (hive router / god prompt in
   `hive.ts` and the god instructions files). A task with `approvalRequired && approvalStatus !== 'approved'`
   must never be dispatched. A task with `retries >= maxRetries` must not be re-queued; it goes to
   `blocked` (or `failed`) with a note.
4. Observability: record approval requested / approved / rejected / retry-limit events (kind `task`).
5. Tests: unapproved task is not dispatched; approve → dispatched; retry limit stops re-queue.

### 6.3 Persist observability (one session)

1. In `PersistStore` (`src/main/db.ts`) add table:
   ```sql
   CREATE TABLE IF NOT EXISTS observability_events (
     id TEXT PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL,
     agent_id TEXT, task_id TEXT, summary TEXT NOT NULL, details TEXT
   );
   CREATE INDEX IF NOT EXISTS idx_obs_ts ON observability_events(ts);
   CREATE INDEX IF NOT EXISTS idx_obs_agent ON observability_events(agent_id);
   CREATE INDEX IF NOT EXISTS idx_obs_task ON observability_events(task_id);
   ```
   Must work on both `better-sqlite3` and the `node:sqlite` fallback (check how `db.ts` abstracts them).
2. `ObservabilityStore.record` writes through; keeps the in-memory ring as a cache; loads the newest
   2,000 at start-up.
3. Cap at 50,000 rows; trim hourly (and at start-up).
4. `details` is JSON — **never store secrets** (strip keys named like `token`, `key`, `secret`,
   `password`, `authorization` before writing).
5. Test: record → restart server (in the test runner) → event still returned by
   `/api/observability/activity`.

### 6.4 Dashboard check

- Labels distinguish **recorded** vs **estimated** numbers.
- Workloads show real agent names.
- Empty states read well (no hive yet, no events yet).
- Uses `DESIGN.md` tokens; Arabic/RTL doesn't break the layout (the i18n tests check that strings are
  translatable — add keys rather than hard-coded English).

---

### Done when

- [ ] All gates pass; new tests pass.
- [ ] QA checklist §8 passes on a real temp hive; results recorded.
- [ ] Decision about `failed` status recorded.
- [ ] `progress.md` updated.

---

# Part 12 — docs/build/step-7-packaging.md

## Step 7 — Production packaging and docs

**Goal:** on a fresh clone, a few commands produce a web version that serves the UI and the API on
**one port**, with no dev servers, and the desktop app still builds. Native modules work for both.

**Prerequisite:** steps 4–6 done.

**Files to give an LLM:** `00-project-brief.md`, `progress.md`, this file,
`01-setup-and-gates.md`. Source: `package.json`, `vite.web.config.ts`, `tsconfig.server.json`,
`src/server/index.ts`, `src/server/httpApi.ts`, `src/server/security.ts`, `src/server/serverPaths.ts`,
`src/main/db.ts`, `src/main/pty.ts` (how `node-pty` is loaded), `tools/run-server-tests.cjs`,
`README.md`.

**Branch:** `git switch -c web/step-7`

---

### 7.1 Native modules — one checkout, two runtimes (done; measured selective setup)

The modules do not need parallel copies. Measurements on Windows x64: Node 24.19.0 has module ABI
137; Electron 32.3.3 embeds Node 20.18.1 (ABI 128, N-API 9). `node-pty` 1.1.0 ships a Node-API
prebuild, and a shell-spawn smoke check succeeds under both Node and Electron. `better-sqlite3`
11.10.0 has a raw-ABI binding: its existing binary does not load under plain Node, while the web
server already uses Node 24's built-in `node:sqlite` fallback.

Implementation: `postinstall` runs `electron-rebuild -f -w better-sqlite3` only. `node-pty` stays on
its shared Node-API prebuild. `electron-builder.yml` sets `npmRebuild: false` so packaging does not
rewrite the shared PTY binary or rebuild already prepared modules. This is the selective equivalent
of option A; no custom dual-directory loader or second server install is needed.

Verified locally: Electron's embedded Node opened an in-memory `better-sqlite3` DB and queried it;
`node-pty` spawned `cmd.exe` under both runtimes; the server's Node runtime still uses its built-in
SQLite path. A full Electron GUI launch with a throwaway profile remains under B-ENV-4 and is a
separate gate.

---

### 7.2 Server build

- Bundle `src/server/index.ts` with esbuild (`platform: 'node'`, `format: 'cjs'`, `target: 'node22'`),
  externals: `node-pty`, `better-sqlite3`, `libsodium-wrappers`, `ws` → `out/server/index.cjs`.
- `REPO_ROOT` / `APP_VERSION` in `serverPaths.ts` use `__dirname`; make them correct from
  `out/server/` (inject version with esbuild `define`; resolve resources relative to the bundle).
- Script: `"build:server": "node tools/build-server.cjs"`.

### 7.3 Serve the UI from the server

- `npm run build:web` → `dist/web`.
- In `httpApi.ts`, after API routes: serve `dist/web` files (correct MIME types, cache headers for
  hashed assets, `index.html` fallback for non-`/api` GETs). Block path traversal (`/../`, encoded
  variants) — test it.
- On `GET /` (and the SPA fallback): set cookie `md_token=<token>; HttpOnly; SameSite=Strict; Path=/`.
  The client already accepts cookie auth (check `extractHttpToken` and the WS upgrade).
- Production allowed origin = the server's own origin only (no `:3000`); no CORS headers.

### 7.4 Start script

- `"start:web": "node out/server/index.cjs"` — prints `http://127.0.0.1:<port>/` and, with `MD_OPEN=1`,
  opens the default browser.
- Port from `MD_API_PORT` (default 3001). Clear error if the port is taken.
- Still refuses non-loopback binds (decision D4).

### 7.5 Docs

- `README.md`: a "Run in the browser" section — requirements, `npm install`, `npm run build:web`,
  `npm run build:server`, `npm run start:web`; the security model (this computer only, token, how to
  rotate with `MD_ROTATE_TOKEN=1`); data folder location (`~/.munder-difflin`, `MD_DATA_DIR`).
- Update `BUILD.md` §6 checklist, `01-setup-and-gates.md`, the brief's "Key facts".

### 7.6 Tests

- `test/server-static.test.mjs`: `/` returns HTML and sets the cookie; `/assets/<hashed>.js` served;
  traversal attempts 404; unknown `/api/x` → 404 JSON (not `index.html`).
- Fresh-clone rehearsal: clone into a temp folder, follow the README exactly, record every step's
  result in the handoff note.

---

### Done when

- [ ] Fresh clone → `npm install` → `npm run build:web` → `npm run build:server` → `npm run start:web`
      → app works in the browser end to end.
- [ ] `npm run build` and an Electron launch with a temp profile both work from the same checkout.
- [ ] All gates pass; QA checklist §15 (desktop regression), §16 (packaging), §17 (cross-browser) pass.
- [ ] `progress.md`: every step "Done (verified)".

---

# Part 13 — docs/build/prompts.md

## Prompts — copy, fill in the `<…>`, paste into any LLM

Always attach (or paste) `docs/build/00-project-brief.md` and `docs/build/progress.md` first.

---

### 1. Start a step

```
You are working on the Munder Difflin web port. I've attached:
- 00-project-brief.md (project context and hard rules — follow them exactly)
- progress.md (current status and the last handoff note)
- <step file, e.g. step-3-office-engine.md>
- repo-guide.md + repo-map.md (how to find code without scanning — use them before any search)
- 01-setup-and-gates.md (commands and the gates every step must pass)

Do only sub-step <n.m> from the step file. Before writing code:
1. Tell me which source files you need to read (or read them if you have file access).
2. Give me a short plan (files to change, what changes, how you'll test it).
3. Wait for my OK.

Then implement it, run all gates in 01-setup-and-gates.md §4 (or give me the exact commands and
wait for the output), and finish with the report format from the brief. Update
progress.md (status, decisions, handoff note).

If something in the step file is wrong or out of date, stop and tell me instead of guessing.
```

### 2. Continue after a break / new session

```
Continue the Munder Difflin web port. Attached: 00-project-brief.md, progress.md,
<step file>. Read the latest handoff note in progress.md §6. Check the repo state
(`git status`, `git log --oneline -5`) and tell me:
- what the last session finished,
- anything half-done or uncommitted,
- the exact next sub-step.
Then wait for my OK before changing anything.
```

### 3. Chat-only LLM (can't read files or run commands)

```
You can't access my computer, so work like this:
- Ask me for specific files by path (I'll paste them).
- Give me complete code for each changed file, or unified diffs with enough context to apply.
- Give me the exact PowerShell commands to run, and wait for the output before claiming success.
Follow 00-project-brief.md exactly. Work on sub-step <n.m> of <step file>.
```

### 4. Review a finished step (use a different LLM if you can)

```
Review this change to the Munder Difflin web port as a strict senior reviewer.
Attached: 00-project-brief.md, <step file>, and the diff (`git diff main...web/step-<n>`).

Check, and cite file:line for each finding:
1. Does it do what sub-step <n.m> asks — no more, no less?
2. Could it change Electron/desktop behaviour? (moved code must be behaviour-identical)
3. Security: token/Origin/Host/JSON checks intact? path containment kept? secrets never logged/returned?
4. Silent failures: anything returning undefined/empty instead of an error?
5. Channel names identical to Electron?
6. Tests: do they test the real behaviour? any test edited to pass?
7. Was progress.md updated accurately?

List only real problems, most severe first, each with a concrete failure scenario. Say "no
issues found" if there are none. Don't rewrite the code.
```

### 5. QA run

```
Act as QA for the Munder Difflin web port. Attached: qa-checklist.md and progress.md.
Steps completed: <list>. Test mode: <web-dev | web-prod | electron>.

Go through every checklist item whose Step is completed. For each: what you did, what happened,
pass/fail. Use a throwaway data dir and hive. Treat any browser console error as a failure.
For each failure, write a bug report using the template at the end of the checklist (remove tokens
and keys from any logs). Finish with a summary table: section, passed, failed, skipped.
```

### 6. Something broke — diagnose without guessing

```
<paste the exact error / failing gate output>

This happened after <what changed>. Using 00-project-brief.md rules:
1. Find the root cause — show me the evidence (file:line, log lines). No guessing.
2. Propose the smallest fix.
3. Don't edit tests, don't weaken security, don't run a plain `npm install`.
Wait for my OK before changing files.
```

### 7. End of session handoff

```
We're stopping here. Update progress.md:
- §1 status table for this step,
- §3 known failures if anything changed,
- §4 any decision made this session,
- §6 a new handoff note at the top using the template (Done / Verified / Not verified / Next / Watch out).
Run `npm run docs:bundle`, then commit with message `web: step <n.m> <summary>` (or give me the commands). Then show me the note.
```

---

# Part 14 — docs/build/qa-checklist.md

## Web Port — QA Feature Checklist

Companion to [review-and-architecture.md](./review-and-architecture.md). Use this to test the browser version
against the desktop (Electron) app after each plan step and before any release.

### How to use

- Run each section in **both modes** unless marked *Web only* or *Electron only*:
  - **Electron:** `npm run dev`
  - **Web (dev):** `npm run dev:web`, open the URL the server prints (it includes the token)
  - **Web (prod):** `npm run start:web` (after plan step 7)
- Mark each item: `[x]` pass, `[ ]` not run, `[!]` fail (add the bug link next to it).
- The **Step** column says which plan step makes the item testable. Items for steps that aren't done
  yet are expected to fail; skip them.
- Keep the browser DevTools console open. **Any red error or `unmapped cth.` warning is a fail**,
  even if the feature looks right.
- Use a throwaway hive folder and a throwaway data dir (`MD_DATA_DIR`) — never your real office.

### Test run record

| Field | Value |
|---|---|
| Date | |
| Tester | |
| Build / commit | |
| OS | Windows 11 / macOS / Linux |
| Browser + version | Chrome / Edge / Firefox / Safari |
| Engines installed | Claude Code / Codex / Gemini / … |
| Plan steps completed | 0 1 2 3 4 5 6 7 |

---

### 0. Automated checks (run first)

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | `npm run typecheck` | Exit 0 | 0 |
| [ ] | `npx tsc --noEmit -p tsconfig.server.json` | Exit 0 | 0 |
| [ ] | `npm run test:focused` | All pass | 0 |
| [ ] | `npm run test:server` | All pass (API, security, PTY, hive) | 0–3 |
| [ ] | `test/ipc-coverage.test.cjs` | No missing channels outside the Electron-only list | 4 |

### 1. Security *(Web only)*

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | `GET /api/health` with no token | 200 | 1 |
| [ ] | `GET /api/config` with no token | 401 | 1 |
| [ ] | `GET /api/config` with a wrong token | 401 | 1 |
| [ ] | POST with valid token but `Content-Type: text/plain` | 415 | 1 |
| [ ] | Any request with `Origin: https://evil.example` | 403 | 1 |
| [ ] | Request with `Host: evil.example:3001` (DNS rebinding) | 403 | 1 |
| [ ] | WebSocket connect with no token | Refused | 1 |
| [ ] | WebSocket connect from a foreign Origin | Refused | 1 |
| [ ] | Server started with `MD_API_HOST=0.0.0.0` and no `MD_ALLOW_REMOTE` | Refuses to start, clear message | 1 |
| [ ] | Server is not reachable from another machine on the LAN | Connection refused | 1 |
| [ ] | Open the app URL, then check the address bar | Token removed from the URL | 1 |
| [ ] | `GET /api/config` response body | No Slack tokens, webhook secret or API keys; only `has…` flags | 1 |
| [ ] | Server log after saving an API key | Key value never printed | 1 |
| [ ] | `.api-token` and `.secret-key` in the data dir | Exist; not readable by other OS users (macOS/Linux: mode 600) | 1 |
| [ ] | `fs` read/write with `rel` = `..\..\Windows\win.ini` | Refused (path containment) | 1 |
| [ ] | Upload a file larger than the cap | Rejected with a clear error | 5 |

### 2. Startup and onboarding

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | First start with empty data dir | Onboarding appears | 3 |
| [ ] | Pick a hive folder (web: folder picker modal / pasted path) | Folder accepted; non-empty folder warning shown when relevant | 3, 5 |
| [ ] | Finish onboarding | Lands on the floor with Michael at his desk, **no server restart** | 3 |
| [ ] | Restart server, reload page | Same office loads; no onboarding | 3 |
| [ ] | Boot splash | Disappears once data loads; never stuck | 2 |
| [ ] | Settings → About | Correct version number | 4 |
| [ ] | Stop the server while the page is open | UI shows disconnected state, no crash | 4 |
| [ ] | Start the server again | Page reconnects on its own; terminals and board refresh | 2, 4 |

### 3. Agents (hire, edit, remove)

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Add agent: name, role, engine, model | Agent appears on the floor and in the roster | 4 |
| [ ] | Add agent from a briefing template | Fields prefilled from template | 4 |
| [ ] | Specialist templates list | Michael, Dwight, Pam, Jim, Angela, Oscar, Stanley present | — |
| [ ] | Create, edit, delete a custom template | Persists across restart; built-ins can't be deleted | — |
| [ ] | Import a hire file | Agent created from file | 5 |
| [ ] | Rename agent | New name everywhere (floor, roster, board) | 4 |
| [ ] | Change role | Saved and shown | 4 |
| [ ] | Hold / unhold agent | Agent stops / resumes taking work | 4 |
| [ ] | Set a token cap for one agent | Cap saved; agent is stopped when it hits the cap | 4 |
| [ ] | Archive / remove agent | Gone from floor; history kept | 4 |
| [ ] | Max workers limit | Extra agents queue instead of starting | 4 |

### 4. Engines and CLI setup

Test with at least one installed engine and one **missing** engine.

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Settings → Prerequisites | Each engine shows ready / missing correctly | 4 |
| [ ] | Agent with a missing CLI | "Install" card in its terminal | 4 |
| [ ] | Click Install | Installer runs, progress visible, agent starts after | 4 |
| [ ] | Sign-in flow for an engine | Login completes inside the app; agent starts | 4 |
| [ ] | Codex folder allow / withdraw | Folder lists update | 4 |
| [ ] | Custom command engine | Starts the given command | 4 |
| [ ] | Local model (Ollama / LM Studio) configured in Settings | Agent uses it | 4 |

### 5. Terminals

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Open an agent's terminal | Shows live CLI output | 2 |
| [ ] | Type a command and press Enter | Input reaches the process; output appears | 2 |
| [ ] | Resize the window / panel | Terminal reflows; no garbled lines | 2 |
| [ ] | Reload the page | Recent output still visible (scrollback) | 2 |
| [ ] | Close the tab, let the agent work, reopen | Output produced while closed is visible | 2 |
| [ ] | Two browser tabs on the same office | Both show the same terminal output | 2 |
| [ ] | Copy text from terminal | Clipboard has the text | 2 |
| [ ] | Paste into terminal | Text arrives once | 2 |
| [ ] | Click a link / file path in terminal | Opens in new tab / editor | 5 |
| [ ] | Kill / restart terminal | Process ends / restarts; exit message shown | 2 |
| [ ] | Process exits with error | Exit code shown; recorded under Failures in observability | 2 |
| [ ] | Unicode / Arabic / emoji output | Renders correctly | 2 |
| [ ] | Long-running output (e.g. 10k lines) | UI stays responsive | 2 |

### 6. Michael and the hive (core loop)

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Send Michael a request from the UI | Reaches his inbox; he starts working | 3 |
| [ ] | Michael delegates to another agent | Message appears in that agent's inbox; agent wakes | 3 |
| [ ] | Agent replies | Reply delivered back; shown in messages | 3 |
| [ ] | Message to an unknown / archived agent | Handled gracefully (bounced, logged) | 3 |
| [ ] | Hive folder `git log` | Commits created by the app only | 3 |
| [ ] | **Ask me**: Michael asks a question | Shows in Ask me | 4 |
| [ ] | Answer an Ask me question | Answer reaches Michael; card unblocks | 4 |
| [ ] | Event log | New events appear live | 4 |
| [ ] | Server restart mid-task | Work resumes; no lost messages | 3 |

### 7. Task board (Command Center)

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Create a task | Appears in To do | 4 |
| [ ] | Drag task between columns | Status updates and persists | 4 |
| [ ] | Assign task to an agent | Agent notified | 4 |
| [ ] | Task with dependencies | Shown as blocked until deps are done | 4, 6 |
| [ ] | Delete a task | Removed; doesn't return after reload | 4 |
| [ ] | Bulk patch tasks | All updated | 4 |
| [ ] | Old done tasks | Archived by hygiene; archive viewable | 3 |
| [ ] | Board updates live when an agent changes a task | No reload needed | 4 |

### 8. Orchestration and observability *(new features)*

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Orchestration graph | Nodes and edges match the board | 6 |
| [ ] | Workloads | Grouped by the real assignee, not "unassigned" | 6 |
| [ ] | Dependency cycle (A→B→A) | Deadlock flagged; cycle listed | 6 |
| [ ] | Retry a task | Goes back to To do; retry count +1; stays on board | 6 |
| [ ] | Retry past the limit | Refused with message | 6 |
| [ ] | Approval required task (if enabled) | Held until approved in Ask me | 6 |
| [ ] | Observability dashboard opens | Activity, communications, failures, usage tabs load | — |
| [ ] | Filter by agent / kind / task / text | Results filter correctly | — |
| [ ] | Task trace | Shows events for that task in time order | — |
| [ ] | Usage numbers | Match the cost panel; marked recorded vs estimated | 6 |
| [ ] | Restart server | Observability history still there | 6 |

### 9. Guard rails

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Pause / resume an agent | Agent stops / continues | 4 |
| [ ] | Halt an agent | Process stopped | 4 |
| [ ] | Steer an agent (send instruction mid-task) | Instruction lands | 4 |
| [ ] | Circuit breaker: agent loops or errors repeatedly | Breaker trips; agent paused; UI shows state | 3, 4 |
| [ ] | Office cost cap reached | Work stops; user notified | 3 |

### 10. Memory and knowledge

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Memory status | Shows enabled / model | — |
| [ ] | Search shared memory | Relevant results | — |
| [ ] | Per-agent memory view | Shows that agent's notes | 4 |
| [ ] | Knowledge: add text | Doc listed | — |
| [ ] | Knowledge: add files (web: upload) | Doc listed; searchable | 5 |
| [ ] | Knowledge search | Correct hits | — |
| [ ] | Delete knowledge doc | Gone from list and search | — |

### 11. Files, editor and git

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Browse an agent's folder | Tree loads | 4 |
| [ ] | Open and edit a file; save | Saved on disk | 4 |
| [ ] | Create file / folder | Created | 4 |
| [ ] | Rename / move | Done | 4 |
| [ ] | Trash a file | Moved to trash, not hard-deleted | 4 |
| [ ] | Search in files | Results with line numbers | 4 |
| [ ] | Binary / image file | Preview or clear "can't open" message | 4 |
| [ ] | Reveal in Explorer / Finder | Opens on the server machine | 5 |
| [ ] | Git status, diff, log graph, branches | Correct | 4 |
| [ ] | Commit selected files | Commit created | 4 |
| [ ] | Checkout branch | Switched | 4 |
| [ ] | Worktrees list / remove | Correct | 4 |
| [ ] | GitHub issues panel | Loads (with token) | 4 |

### 12. Settings, keys and integrations

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Save an API key | Shows as set; survives restart; never shown in full | 4 |
| [ ] | Clear an API key | Removed | 4 |
| [ ] | Give a key to selected agents only | Only those agents get it in their env | 4 |
| [ ] | Custom secret add / remove | Works | 4 |
| [ ] | MCP server: add from catalog / by hand | Agent can use the tool | 4 |
| [ ] | Skills: browse catalog, install, uninstall | Works | 4 |
| [ ] | Change hive folder | Office switches | 4 |
| [ ] | Reset all (throwaway data only) | Back to onboarding | 4 |
| [ ] | Change language (incl. Arabic, right-to-left) | UI translated; layout mirrors | — |
| [ ] | Light / dark theme | Switches; readable | — |
| [ ] | Notifications on (web: browser permission prompt) | Notification shows on Ask me | 5 |

### 13. Triggers, schedules and integrations

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Create a scheduled trigger (1 min ahead) | Fires; work starts | 4 |
| [ ] | Weekly schedule | Next run time correct | 4 |
| [ ] | Webhook trigger: call the URL | Work starts; history entry added | 4 |
| [ ] | Webhook with wrong secret | Rejected | 4 |
| [ ] | Trigger history | Shows runs | 4 |
| [ ] | Slack: send work from a thread | Answer posted back in the same thread | 4 |
| [ ] | Slack: stop / timeout | Handled; state persists | 4 |
| [ ] | Telegram (if configured) | Works like Slack | 4 |
| [ ] | Missions list | Loads | 4 |

### 14. Browser replacements for desktop-only features *(Web only)*

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | `platformKind` | `web` in browser, `electron` in desktop | 5 |
| [ ] | Window controls, login item, sleep screen, graphics restart, updater | Hidden in web mode | 5 |
| [ ] | Folder picker modal | Navigate dirs, pick, paste a path | 5 |
| [ ] | Drag a file onto the app / attach a file | Uploaded; agent receives the server path | 5 |
| [ ] | Paste an image from clipboard | Saved; path given to agent | 5 |
| [ ] | External links | Open in new tab; `javascript:` / `file:` links blocked | 5 |
| [ ] | Close tab while agents run | Agents keep running on the server | 3 |

### 15. Desktop regression *(Electron only — run every step)*

| ✓ | Check | Expected |
|---|---|---|
| [ ] | `npm run dev` starts; floor loads | Same as before the port |
| [ ] | Hire agent, terminal works, Michael routes a message | Works |
| [ ] | Native folder dialog, reveal in Finder/Explorer | Works |
| [ ] | Window controls, close confirmation, auto-update check | Works |
| [ ] | `npm run dist` for the current OS | Installer builds and runs |

### 16. Packaging *(Web prod)*

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Fresh clone → install → `build:web` → `build:server` → `start:web` | Works with no manual fixes | 7 |
| [ ] | Native modules load under plain Node | No `NODE_MODULE_VERSION` error | 7 |
| [ ] | One port serves UI and API | Yes; no CORS headers in responses | 7 |
| [ ] | Deep link / page refresh on a sub-route | Loads (SPA fallback) | 7 |
| [ ] | Static path traversal (`/../package.json`) | 404 | 7 |
| [ ] | `Ctrl+C` on server | Clean shutdown; agent processes stopped | 7 |

### 17. Cross-browser and performance *(Web only)*

| ✓ | Check | Expected |
|---|---|---|
| [ ] | Chrome, Edge, Firefox (latest) | Core loop (sections 5–7) works in each |
| [ ] | Safari (macOS) | Core loop works |
| [ ] | 10 agents running | Floor animation smooth; terminals responsive |
| [ ] | 1-hour soak with agents active | No memory growth in browser or server beyond ~2× start |
| [ ] | Window narrow (1024 px) and large (2560 px) | Layout usable |

---

### Bug report template

```
Title:      [web|electron] <area>: <what's wrong>
Checklist:  section <n>, item "<text>"
Build:      <commit>   Mode: web-dev | web-prod | electron
OS/Browser: <…>
Steps:      1. … 2. … 3. …
Expected:   <…>
Actual:     <…>
Console / server log: <paste, with tokens and keys removed>
```

---

# Part 15 — docs/build/review-and-architecture.md

## Web Port — Status Review & Detailed Implementation Plan

Reviewed: 2026-11-28
Audience: the coding agent continuing the Electron → browser port of Munder Difflin.
Read the whole file before editing anything. Work the steps in order; each one has an exit gate.
Status, known failures, decisions and handoff notes live in [progress.md](./progress.md).
Agent rules live in [CLAUDE.md](../../CLAUDE.md).

---

### 1. Goal

Run Munder Difflin as a **local web app**:

- A Node server (`src/server/`) replaces the Electron main process.
- The existing React renderer (`src/renderer/`) runs unchanged in a normal browser.
- Browser ↔ server over HTTP (`/api/*`) and one WebSocket (`/ws`).
- **The Electron build must keep working exactly as before.** Every extraction from
  `src/main/index.ts` must be behaviour-preserving for Electron.

---

### 2. Current state (what already exists)

| Piece | File(s) | State |
|---|---|---|
| Server entry / boot | `src/server/index.ts` | Boots. Wires PTY + scrollback, hive, hook server, memory, knowledge, telemetry, SQLite (`node:sqlite` fallback), security. |
| HTTP router (no Express) | `src/server/httpApi.ts`, `src/server/security.ts` | Works. JSON in/out, `:param` routes, 10 MB body cap, Bearer/cookie token auth, Content-Type CSRF guard, Origin/Host checks. |
| WebSocket | `src/server/wsServer.ts` | `noServer` upgrade with token + Origin checks. Broadcast + scrollback capture work. RPC (`ws.handle`) ready for Step 4. |
| Scrollback | `src/server/scrollback.ts` | 256 KB ring buffer per PTY id + `GET /api/pty/:id/scrollback` + 60s post-exit cleanup. |
| Paths + secrets | `src/server/serverPaths.ts` | Data dir `~/.munder-difflin` (or `MD_DATA_DIR`). libsodium key + `.api-token` (`loadOrCreateApiToken()`). |
| OfficeHost | `src/server/webHost.ts` | Works. |
| REST routes (~56) | `src/server/routes.ts` | config, pty (+ scrollback), hive (read + task CRUD), memory, knowledge, telemetry, git (4), fs (4), db, templates, orchestration, observability. |
| New features | `src/server/observability.ts`, `orchestration.ts`, `agentTemplates.ts`, `src/renderer/src/components/ObservabilityDashboard.tsx` (mounted in `App.tsx`) | Server-only; not in Electron. |
| Browser bridge | `src/renderer/src/api/client.ts` (first import in `main.tsx`) | Installs `window.cth` when not in Electron, handles `?token=` → `sessionStorage` + Bearer/WS auth, scrollback replay on `onPtyData`, `pty:data:<id>` & `pty:exit:<id>` channels. |
| Scripts | `package.json` → `dev:server` (tsx), `dev:web:vite`, `dev:web`, `build:web`, `typecheck:server`, `test:server` | Vite is installed in `.tools/node_modules`. `test:server` runs `tools/run-server-tests.cjs` in isolated `MD_DATA_DIR`. |
| API & Security tests | `test/server-api.test.mjs`, `test/server-security.test.mjs`, `test/server-pty.test.mjs` | **17/17 pass** via `npm run test:server`. |

Size of the remaining surface (measured):

- `src/preload/index.ts`: 1,925 lines, **427 keys** on `window.cth`, 277 `ipcRenderer` calls.
- `src/main/index.ts`: 8,415 lines, **221 `ipcMain` handlers** between lines 1246 and 7733.
  By prefix: hive 41, pty 16, git 14, config 11, fs 11, app 10, integrations 10, control 9,
  slack 8, kg 7, webhooks/webhook 11, codex 6, skills 5, telemetry 4, worktrees 4, workers 3,
  history 3, triggerHistory 3, customSecret 3, providerKey 3, graphics 3, realtime 3, window 3,
  and ~20 smaller groups.
- **135 `window.cth` methods are called by the renderer but not mapped** in `client.ts`.

---

### 3. Review findings (all verified)

#### Blockers

**B1 — [CLOSED in Step 2] Terminal output never reaches the browser.**
Fixed: `client.ts` now subscribes to `` `pty:data:${id}` `` and `` `pty:exit:${id}` ``, and replays `/api/pty/:id/scrollback` first. Verified in `test/server-pty.test.mjs`.

**B2 — [CLOSED in Step 1] Unauthenticated API that can run commands (cross-site request forgery).**
Fixed: `src/server/security.ts`, `httpApi.ts`, and `wsServer.ts` enforce `loadOrCreateApiToken()` (401 without token), `Content-Type: application/json` (415 on `text/plain` CSRF), and Origin/Host checks (403). Verified in `test/server-security.test.mjs`.

**B3 — The office engine is not running.**
All agent lifecycle logic is in `src/main/index.ts`, which `tsconfig.server.json` excludes and
the server never runs. Missing: `hive.scanCommitsAtStart()`, `hive.setDemandWake()`,
`hive.startRouter()` (outbox → inbox delivery; `index.ts:7853-7855`), `startConnectionRequests`,
`startTaskHygiene`, store caps, `ControlRegistry` (`server/index.ts:111` passes `undefined`),
mission scheduler (`index.ts:2045`), usage schedulers (`index.ts:844, 856`), codex daemon sweep,
god (Michael) spawn, worker wake/stop, Slack, triggers, webhooks, CLI install/login.

**B4 — Most UI calls do nothing.**
135 renderer-used methods are unmapped, including `agents`, `listWorkers`, `wakeAgent`,
`stopWorker`, `controlHalt/Pause/Resume/Steer`, `hiveMessages`, `hiveAnswerQuestion(s)`,
`installCli`, `cliSetup*`, `chooseFolder`, `providerKeySet`, `skills*`, `setAgentTokenCap`,
`gitCheckout`, `gitCommitFiles`, and ~40 `on*` subscriptions. The Proxy returns `undefined`
silently. Its `on*` fallback derives names like `hiveAgentSpawned`, which the server never emits.

#### Correctness bugs

**C1 — `orchestration.ts` doesn't match the task schema.** `HiveTask` (`src/main/hive.ts:195+`)
uses `status: 'todo'|'doing'|'blocked'|'done'`, `assignee`, numeric `priority`. The new code
uses `pending`, `in_progress`, `running`, `failed`, `owner`. Results: all workloads group under
`unassigned`; `retryHiveTask` writes `status: 'pending'` (invalid, so the card falls off the board);
`failed` is never counted. The task observability calls in `routes.ts:186, 203` read `owner` too.

**C2 — Retries/approvals are cosmetic.** `retries`, `maxRetries`, `approvalRequired`,
`approvalStatus` are just merged into the card by `patchTask` (`hive.ts:3352`); nothing reads them.

**C3 — [CLOSED 2026-11-28] Typecheck.** `typecheck:node`, `typecheck:web` and `typecheck:server`
all pass now that the `electron` devDependency is installed. (Step 4.1 still removes the
`electron` import from the shared preload API on purpose.)

**C4 — [CLOSED in Step 2] Output dropped with no browser connected.**
Fixed: `broadcastOwner().isDestroyed()` returns `false` and `ScrollbackBuffer` (`src/server/scrollback.ts`) captures up to 256 KB per PTY id for reconnect replay.

#### Environment gaps

Moved to [progress.md](./progress.md) §2 (status lives there, not here).

#### Minor

- ~~Duplicate `setExitHandler`, unused imports, `ts-node` header comment~~ — fixed in step 0.
- ~~`/api/health` dead second handler + `require('../../package.json')` in 3 places~~ — fixed
  2026-11-28; version now comes from `APP_VERSION` in `serverPaths.ts`.
- ~~Not a git repository~~ — fixed 2026-11-28 (Git installed, baseline commit made).
- Observability is in memory only (2,000 events, lost on restart) — step 6.3.
- The secret key is plaintext hex beside the data; web and desktop use different data dirs — D5.
- `REPO_ROOT`/`APP_VERSION` derive from `__dirname`; revisit when bundling in step 7.1.

---

### 4. Target architecture

Do **not** keep hand-writing one REST route plus one client method per IPC call. Reuse the
existing IPC contract over a pluggable transport.

```
 Renderer (unchanged)
   window.cth = buildCthApi(transport)          src/preload/cthApi.ts   (new, shared)
        │
        ├─ Electron:  transport = ipcRenderer   src/preload/index.ts    (thin wrapper)
        └─ Browser:   transport = WsTransport   src/renderer/src/api/client.ts
                         │  invoke  → WS {id, method: channel, params: args[]}
                         │  events  ← WS {channel, payload: args[]}
                         ▼
 Server: IpcRegistry (ipcMain-compatible)       src/server/ipcRegistry.ts (new)
        ▲
        │ register<Group>(ipc, deps)            src/main/ipc/<group>.ts (new, shared)
        │ called by BOTH Electron main and the server
```

Rules:
- Channel names stay byte-for-byte identical to Electron (`pty:data:<id>`, `hive:agentSpawned`, …).
- Handlers receive a fake `event` object `{ sender: PtyOwner, clientId }` so code that uses
  `evt.sender` keeps working.
- Existing REST routes stay (tests and new features use them). They can coexist with RPC.

---

### 5. Detailed steps

Moved to **[docs/build/](./)** — one self-contained file per step, written so any LLM can follow it.
Start with [BUILD.md](../../BUILD.md). Those files are the source of truth for instructions; this file keeps the
original review (findings and architecture) for background.

| Step | File |
|---|---|
| Setup + gates | [01-setup-and-gates.md](./01-setup-and-gates.md) |
| Verify 0–2 | [02-verify-steps-0-2.md](./02-verify-steps-0-2.md) |
| 3 | [step-3-office-engine.md](./step-3-office-engine.md) |
| 4 | [step-4-shared-ipc.md](./step-4-shared-ipc.md) |
| 5 | [step-5-browser-replacements.md](./step-5-browser-replacements.md) |
| 6 | [step-6-orchestration-observability.md](./step-6-orchestration-observability.md) |
| 7 | [step-7-packaging.md](./step-7-packaging.md) |

---

### 6. Working conventions

- Windows, PowerShell 5.1: no `&&`; use `;` and `if ($?) { … }`.
- Dev: `npm run dev:server` (:3001) + `npm run dev:web:vite` (:3000), or `npm run dev:web`.
  A previous server may already hold the ports — check with
  `Get-NetTCPConnection -LocalPort 3001,3000 -State Listen` and stop the old one first.
- `src/main/index.ts` is excluded from `tsconfig.server.json`. Anything the server needs must live in
  a module with no `electron` import.
- New UI uses tokens from `DESIGN.md`.
- Never change Electron behaviour while extracting; the 100+ `test/*.test.cjs` files are the guard.
- Keep secrets out of logs and out of `GET /api/config` (already redacted — keep it that way for any
  new secret fields).

---

### 7. Questions for the user

Answered 2026-11-28 (details in progress.md §4):

1. ~~Local only or remote?~~ **This computer only** (D4).
2. ~~Shared or separate data dir?~~ **Separate** (D5). Step 3 must not touch the desktop app's data.
3. ~~Enforce retries/approvals?~~ **Enforce** (D6) — do step 6.2.

Still open — ask at step 6.1: should `HiveTask` get a `failed` status?
