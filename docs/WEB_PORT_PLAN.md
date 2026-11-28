# Web Port — Status Review & Detailed Implementation Plan

Reviewed: 2026-11-28
Audience: the coding agent continuing the Electron → browser port of Munder Difflin.
Read the whole file before editing anything. Work the steps in order; each one has an exit gate.
Status, known failures, decisions and handoff notes live in [WEB_PORT_PROGRESS.md](./WEB_PORT_PROGRESS.md).
Agent rules live in [CLAUDE.md](../CLAUDE.md).

---

## 1. Goal

Run Munder Difflin as a **local web app**:

- A Node server (`src/server/`) replaces the Electron main process.
- The existing React renderer (`src/renderer/`) runs unchanged in a normal browser.
- Browser ↔ server over HTTP (`/api/*`) and one WebSocket (`/ws`).
- **The Electron build must keep working exactly as before.** Every extraction from
  `src/main/index.ts` must be behaviour-preserving for Electron.

---

## 2. Current state (what already exists)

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

## 3. Review findings (all verified)

### Blockers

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

### Correctness bugs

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

### Environment gaps

Moved to [WEB_PORT_PROGRESS.md](./WEB_PORT_PROGRESS.md) §2 (status lives there, not here).

### Minor

- ~~Duplicate `setExitHandler`, unused imports, `ts-node` header comment~~ — fixed in step 0.
- ~~`/api/health` dead second handler + `require('../../package.json')` in 3 places~~ — fixed
  2026-11-28; version now comes from `APP_VERSION` in `serverPaths.ts`.
- ~~Not a git repository~~ — fixed 2026-11-28 (Git installed, baseline commit made).
- Observability is in memory only (2,000 events, lost on restart) — step 6.3.
- The secret key is plaintext hex beside the data; web and desktop use different data dirs — D5.
- `REPO_ROOT`/`APP_VERSION` derive from `__dirname`; revisit when bundling in step 7.1.

---

## 4. Target architecture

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

## 5. Detailed steps

Moved to **[docs/build/](./build/)** — one self-contained file per step, written so any LLM can follow it.
Start with [BUILD.md](../BUILD.md). Those files are the source of truth for instructions; this file keeps the
original review (findings and architecture) for background.

| Step | File |
|---|---|
| Setup + gates | [01-setup-and-gates.md](./build/01-setup-and-gates.md) |
| Verify 0–2 | [02-verify-steps-0-2.md](./build/02-verify-steps-0-2.md) |
| 3 | [step-3-office-engine.md](./build/step-3-office-engine.md) |
| 4 | [step-4-shared-ipc.md](./build/step-4-shared-ipc.md) |
| 5 | [step-5-browser-replacements.md](./build/step-5-browser-replacements.md) |
| 6 | [step-6-orchestration-observability.md](./build/step-6-orchestration-observability.md) |
| 7 | [step-7-packaging.md](./build/step-7-packaging.md) |

---

## 6. Working conventions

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

## 7. Questions for the user

Answered 2026-11-28 (details in WEB_PORT_PROGRESS.md §4):

1. ~~Local only or remote?~~ **This computer only** (D4).
2. ~~Shared or separate data dir?~~ **Separate** (D5). Step 3 must not touch the desktop app's data.
3. ~~Enforce retries/approvals?~~ **Enforce** (D6) — do step 6.2.

Still open — ask at step 6.1: should `HiveTask` get a `failed` status?
