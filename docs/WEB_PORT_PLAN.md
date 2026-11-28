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

**C3 — [PARTIALLY CLOSED in Step 0] Typecheck.**
- `tsconfig.server.json`: **PASSES (0 errors)** — fixed `sample.input/output/usd` in `src/server/index.ts`, `Uint8Array` in `src/main/fs.ts`, duplicate `setExitHandler`, and unused imports.
- `tsconfig.web.json`: **GAP** — `client.ts` and `@types/react-dom` fixed, but `src/preload/index.ts` still imports `'electron'` (missing because `electron` devDependency is skipped without `git` for `@electron/node-gyp`). Will resolve cleanly when Step 4 extracts `src/preload/cthApi.ts` with zero `electron` imports.

**C4 — [CLOSED in Step 2] Output dropped with no browser connected.**
Fixed: `broadcastOwner().isDestroyed()` returns `false` and `ScrollbackBuffer` (`src/server/scrollback.ts`) captures up to 256 KB per PTY id for reconnect replay.

### Gaps Observed on Current Windows Environment
- `git` CLI is not installed on PATH on this machine (`git` commands and git-dependent `test/worktree-deps.test.cjs` fail with `ENOENT`), so Step 0.1 (`git init` / commits) is deferred until `git` is available.
- `electron` devDependency cannot be installed cleanly without `git` due to `@electron/node-gyp@git+ssh://...`; `npm run typecheck:node` and `test/agent-token-cap.test.cjs` require `electron` types/module.
- `npm run test:focused` also has a pre-existing assertion mismatch in `test/agent-provider.test.cjs` (`'-i' !== '-p'`).
- **Step 0 — DONE** (0.2, 0.3 partial, 0.4 `tools/run-server-tests.cjs` + `npm run test:server`; 0.1 deferred due to missing `git`).
- **Step 1 — DONE** (1.1–1.6 complete; 5/5 security tests pass).
- **Step 2 — DONE** (2.1–2.4 complete; PTY streaming + scrollback test passes).

### Minor

- `ptyManager.setExitHandler` is set twice (`server/index.ts:88` and `:158`); the second wins.
- Unused imports in `server/index.ts`: `writeConfig`, `ensureHarnessHome`, `createSpawnAgent`, `REPO_ROOT`.
- Header comment says `node --loader ts-node/esm`; the real command is `npm run dev:server`.
- `/api/health` is checked after the route loop and uses `require()`; breaks in a bundled ESM build.
- Observability is in memory only (2,000 events, lost on restart).
- The secret key is plaintext hex beside the data; web and desktop use different data dirs.
- The folder is **not a git repository**.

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

**Gate for every step** (run all, all must pass before moving on):

```powershell
npm run typecheck
npx tsc --noEmit -p tsconfig.server.json
npm run test:focused
npm run test:server        # added in step 0
```

Commit after each sub-step with a message naming the step (e.g. `web: step 2.1 pty channel fix`).

---

### Step 0 — Baseline and tooling

**0.1 Put the project under git**
1. `git init`; check `.gitignore` covers `node_modules`, `out`, `dist`, `.tools/node_modules`,
   `*.log`, `server-boot.*.log`.
2. `git add -A; git commit -m "baseline: web port phase 1 as found"`.

**0.2 Fix server typecheck**
1. `src/server/index.ts:140-146`: replace the summary with
   `` `${sample.model} usage: ${sample.input} in / ${sample.output} out ($${sample.usd.toFixed(4)})` ``.
2. `src/main/fs.ts:232`: drop the type argument (`Uint8Array` instead of `Uint8Array<…>`) or set
   `"lib": ["ES2022"]` + a TS version that supports the generic; prefer the one-line code change.
3. Remove the duplicate `setExitHandler` at `server/index.ts:88-90` and the unused imports.
4. Fix the header comment to `npm run dev:server`.

**0.3 Fix web typecheck**
- Option A (preferred): add `vite` as a root `devDependency` matching `.tools` version.
- Option B: in `tsconfig.web.json` set `"typeRoots": ["./node_modules/@types", "./.tools/node_modules"]`.
- Confirm `npm run typecheck` (Electron) still passes.

**0.4 Automate the server test**
1. Create `tools/run-server-tests.cjs` that:
   - creates a temp dir (`fs.mkdtempSync(os.tmpdir() + '/md-test-')`),
   - picks a free port (listen on 0, read port, close),
   - spawns `node node_modules/tsx/dist/cli.mjs src/server/index.ts` with env
     `MD_DATA_DIR=<tmp>`, `MD_API_PORT=<port>`,
   - polls `GET /api/health` until 200 (30 s timeout),
   - runs `node --test test/server-*.test.mjs` with `MD_API_URL=http://127.0.0.1:<port>`,
   - kills the server (on Windows `taskkill /pid <pid> /T /F`) and exits with the test exit code.
2. Add `"test:server": "node tools/run-server-tests.cjs"` to `package.json`.
3. Note: the hook server and telemetry collector bind their own ports/sockets; make sure two
   servers (dev + test) don't collide. If they do, add env overrides and pass them in the runner.

**Exit:** all four gate commands green.

---

### Step 1 — Security (before anything else is exposed)

**1.1 Session token**
1. In `serverPaths.ts` add `loadOrCreateApiToken()`: 32 random bytes hex in
   `<userData>/.api-token`, mode `0o600`. Regenerate if `MD_ROTATE_TOKEN=1`.
2. In `httpApi.handleRequest`, before routing: allow without token only `GET /api/health` and
   static files (step 7). Otherwise require `Authorization: Bearer <token>` **or** cookie
   `md_token=<token>`. Compare with `crypto.timingSafeEqual`. Missing/wrong → 401.
3. In `wsServer.attach`, use `new WebSocketServer({ noServer: true })` and handle
   `httpServer.on('upgrade')` yourself: validate token (cookie or `?token=`) and Origin, else
   `socket.destroy()`.

**1.2 Content-Type enforcement**
- For POST/PUT/PATCH with a non-empty body, require `content-type` starting with
  `application/json`; otherwise 415. This alone kills the `text/plain` CSRF.

**1.3 Origin and Host checks (DNS-rebinding protection)**
- Allowed origins: `http://127.0.0.1:<port>`, `http://localhost:<port>`, and the Vite dev origin
  (`http://127.0.0.1:3000`, `http://localhost:3000`) only when `NODE_ENV !== 'production'`.
- If `Origin` is present and not allowed → 403. If `Host` is not `127.0.0.1:<port>` /
  `localhost:<port>` → 403.

**1.4 Bind policy**
- Default host stays `127.0.0.1`. If `MD_API_HOST` is not loopback, refuse to start unless
  `MD_ALLOW_REMOTE=1`, and log a loud warning. (Remote use needs TLS + accounts; out of scope
  unless the user asks — see §7.)

**1.5 Getting the token to the browser**
- Dev: the server prints `http://localhost:3000/?token=<token>`. `client.ts` reads `token` from the
  URL on first load, stores it in `sessionStorage`, strips it from the URL with
  `history.replaceState`, and sends it as `Authorization` on every fetch and `?token=` on the WS.
- Prod (step 7): the server serves `index.html` and sets `md_token` as an `HttpOnly; SameSite=Strict`
  cookie, so no token handling is needed in JS.

**1.6 Tests** (`test/server-security.test.mjs`)
- No token → 401 on `/api/config`.
- Valid token + `text/plain` body → 415.
- Valid token + `Origin: https://evil.example` → 403.
- WS upgrade without token → connection refused; with token → `connected` message.
- Update `server-api.test.mjs` to send the token (runner passes it via env `MD_API_TOKEN`; read
  it from `<MD_DATA_DIR>/.api-token`).

**Exit:** gate green; manual check that the UI still loads via the printed URL.

---

### Step 2 — Terminals work in the browser

**2.1 Channel fix**
- Match Electron: subscribe to `` `pty:data:${id}` `` with a single `data` arg.
  In `client.ts`: `onPtyData: (id, cb) => ws.on(\`pty:data:${id}\`, cb)`.
- Check the Electron `onPtyExit` channel in `src/preload/index.ts` and emit the same name from the
  server (if Electron uses `pty:exit:<id>`, broadcast that instead of `pty:exit`).

**2.2 Don't drop output at zero clients**
- `broadcastOwner().isDestroyed` should return `false` (the server is the owner, not a window).

**2.3 Scrollback replay**
1. In `src/server/` add `ScrollbackBuffer` (ring buffer, default 256 KB per PTY id).
2. Wrap the broadcast owner: every `pty:data:<id>` send also appends to that id's buffer.
3. Add RPC/route `pty:scrollback` (`GET /api/pty/:id/scrollback`) returning the buffer.
4. In `client.ts` `onPtyData`, fetch scrollback once before attaching the live listener, and emit it
   to `cb` first. Dedupe by keeping a byte offset: server returns `{ data, offset }`; live messages
   carry the offset too (change payload to `{ data, offset }` **only in web mode** — or simpler:
   accept a tiny overlap; xterm redraw via `pty:redraw` fixes it).
5. Free the buffer on `pty:exit` after 60 s.

**2.4 Test** (`test/server-pty.test.mjs`)
- Connect WS with token, spawn `cmd.exe /c echo hello-md` (or `sh -c "echo hello-md"`),
  assert a `pty:data:<id>` message containing `hello-md` within 5 s, then assert
  `/api/pty/<id>/scrollback` contains it.

**Exit:** gate green; in the browser, open an agent terminal, type `dir`, see output; refresh, see it again.

---

### Step 3 — Run the office engine on the server

**3.1 Map the boot sequence**
- Read `src/main/index.ts` lines ~740-900 (singletons: `hive` 756, `control` 759, usage
  schedulers 844/856), ~2045 (mission scheduler), and ~7780-7900 (`app.whenReady` start-up:
  codex sweep, `scanCommitsAtStart`, `setDemandWake`, `startRouter`, `startConnectionRequests`,
  `startTaskHygiene`, store caps). Write the ordered list into a comment at the top of the new file.

**3.2 Extract `startOffice`**
1. Create `src/main/office/startOffice.ts` exporting
   `startOffice(host: OfficeHost, deps: OfficeDeps): OfficeHandle` where `OfficeDeps` holds the
   singletons (hive, ptyManager, control, breaker, telemetry, hookServer, memory, knowledge, db)
   and `OfficeHandle` has `stop()`.
2. Move the start-up calls (not the IPC handlers) into it, in the same order. Anything using
   `BrowserWindow`, `app`, `dialog`, `shell`, `powerMonitor` must go behind `OfficeHost`
   (add methods to `src/core/host.ts` as needed, implement in both `electronHost.ts` and
   `webHost.ts`).
3. Call it from `src/main/index.ts` at the original spot. **Diff Electron behaviour:** run
   `npm run test:focused` and launch `npm run dev`, confirm Michael starts and messages route.
4. Call it from `src/server/index.ts` after hook server + telemetry are up. Pass a real
   `ControlRegistry` to `HookServer` (replace the `undefined` at line 111).

**3.3 No hive root yet**
- If `config.harnessHome` is unset, don't start the office; when `POST /api/config/harness-home`
  succeeds, call `startOffice` then (no restart needed). Guard against double start.

**3.4 Shutdown**
- `shutdown()` in `server/index.ts` calls `office.stop()` before killing PTYs.

**3.5 Test** (`test/server-hive.test.mjs`)
- Use a temp `harnessHome`. POST harness-home, then write a message JSON into agent A's
  `outbox/`, assert it appears in agent B's `inbox/` within 10 s and `git log` in the hive has a
  new commit. Reuse fixtures from `test/hive-*.test.cjs` for the message shape.

**Exit:** gate green; in the browser, onboarding creates a hive, Michael's terminal starts, a request
from the UI reaches his inbox.

---

### Step 4 — Shared IPC contract (the bulk of the work)

**4.1 Transport-agnostic preload**
1. Move the body of `src/preload/index.ts` (the `api` object) into `src/preload/cthApi.ts`:
   ```ts
   export interface CthTransport {
     invoke(channel: string, ...args: unknown[]): Promise<any>;
     send(channel: string, ...args: unknown[]): void;
     on(channel: string, listener: (event: unknown, ...args: any[]) => void): void;
     off(channel: string, listener: (...args: any[]) => void): void;
     pathForFile?(file: File): string;
   }
   export function buildCthApi(t: CthTransport) { /* former api object, ipcRenderer → t */ }
   ```
   Mechanical replace: `ipcRenderer.invoke` → `t.invoke`, `ipcRenderer.on` → `t.on`,
   `ipcRenderer.removeListener` → `t.off`, `ipcRenderer.send` → `t.send`,
   `webUtils.getPathForFile` → `t.pathForFile`.
2. `src/preload/index.ts` becomes: build with `ipcRenderer` and `exposeInMainWorld('cth', api)`.
   **Must not import `electron` from `cthApi.ts`.**
3. `cthApi.ts` must be importable by the renderer (add to `tsconfig.web.json` include, or move to
   `src/shared/`). Type-only imports from `../main/*` are fine.

**4.2 Browser transport**
In `client.ts`, replace the hand-written method table with:
```ts
const transport: CthTransport = {
  invoke: (channel, ...args) => wsBridge.rpc(channel, args),
  send:   (channel, ...args) => { void wsBridge.rpc(channel, args).catch(() => {}); },
  on:     (channel, l) => wsBridge.onRaw(channel, l),   // calls l({}, ...payloadArgs)
  off:    (channel, l) => wsBridge.offRaw(channel, l),
  pathForFile: (file) => uploadedPathFor(file)          // step 5
};
window.cth = { ...buildCthApi(transport), ...webOverrides };
```
- RPC requests queue while the socket is reconnecting instead of throwing.
- Add a 60 s RPC timeout that rejects with the channel name.
- Remove the silent Proxy. An unknown method is now a TypeScript error.

**4.3 Server IPC registry**
Create `src/server/ipcRegistry.ts`:
```ts
export class IpcRegistry {
  handle(channel: string, fn: (evt: IpcEvt, ...args: any[]) => unknown): void; // → ws.handle
  on(channel: string, fn: (evt: IpcEvt, ...args: any[]) => void): void;       // fire-and-forget
  removeHandler(channel: string): void;
}
type IpcEvt = { sender: PtyOwner; clientId: string };
```
- WS params arrive as an array → spread into `fn(evt, ...params)`.
- `sender` = `ws.ownerFor(clientId)` so `evt.sender.send(...)` replies to that browser tab.
- Events sent with multiple args must be broadcast as `payload: args[]`; the client spreads them.
  Make `WsClientOwner.send` and `broadcastOwner` **always** send an array to remove the
  `args.length === 1` ambiguity (update the client accordingly).

**4.4 Move handlers out of `src/main/index.ts`**
For each group, create `src/main/ipc/<group>.ts` exporting
`register<Group>(ipc: IpcLike, deps: OfficeDeps)` where `IpcLike` is the subset of `ipcMain` used.
In Electron call it with `ipcMain`; in the server with the `IpcRegistry`. Delete the original block.

Order (core loop first). After each group: gate green, Electron smoke test, browser smoke test.

| # | Group(s) | Count | Browser smoke test |
|---|---|---|---|
| 4.4.1 | `pty:*`, `terminal:*`, `session:*` | 16+2+1 | Hire an agent; its CLI launches in its terminal |
| 4.4.2 | `workers:*`, `hire:*`, `roster:*`, `floor:*` | 3+2+2+1 | Worker list shows live agents; stop works |
| 4.4.3 | `hive:*` | 41 | Send Michael a request; answer an **Ask me** question |
| 4.4.4 | `control:*` | 9 | Pause / resume / halt an agent; breaker state shows |
| 4.4.5 | `config:*`, `providerKey:*`, `customSecret:*`, `folder:*` | 11+3+3+1 | Save an API key in Settings; reload; still set |
| 4.4.6 | CLI install/login/setup (in `pty`/`app` groups), `codex:*` | ~10 | Missing-CLI card → Install runs; login flow completes |
| 4.4.7 | `skills:*`, `integrations:*`, MCP | 5+10 | Install a skill from catalog |
| 4.4.8 | `git:*`, `worktrees:*`, `github:*` | 14+4+2 | Git panel: status, diff, commit, checkout |
| 4.4.9 | `fs:*`, `ide:*` | 11+1 | File tree: create, rename, edit, trash |
| 4.4.10 | `kg:*`, `telemetry:*`, `history:*` | 7+4+3 | Knowledge search; cost panel; command history |
| 4.4.11 | `slack:*`, `telegram:*`, `webhooks:*`, `webhook:*`, `triggers:*`, `triggerHistory:*`, `missions:*` | ~25 | Create a schedule trigger; it fires |
| 4.4.12 | `app:*`, `analytics:*`, `integrity:*`, `dev:*`, rest | ~15 | Settings → About shows version |
| — | `window:*`, `appMenu:*`, `graphics:*`, `dialog:*`, `realtime:*` | — | Electron-only → step 5 |

Tips:
- Handlers that close over module-level state in `index.ts` (e.g. `ptyToAgent`, `liveWebContents()`)
  need that state moved into `OfficeDeps` or a small shared module first.
- `liveWebContents()?.send(...)` → `deps.host.emit(...)` (broadcast) or `evt.sender.send(...)`.
- Keep each PR-sized commit to one group; don't mix refactors.

**4.5 Coverage guard test** (`test/ipc-coverage.test.cjs`)
- Parse `src/preload/cthApi.ts` for every `t.invoke('<channel>'` and `t.send('<channel>'`.
- Boot the server registry in-process (or parse `src/main/ipc/*.ts` for `ipc.handle('<channel>'`).
- Fail listing any channel with no handler, minus an explicit `ELECTRON_ONLY` allow-list
  (step 5). This replaces the "135 unmapped" problem with a permanent guard.

**4.6 Clean up**
- Delete the hand-written entries in `client.ts` that the shared API now covers.
- Keep REST routes used by tests/new features; mark the rest deprecated or delete them.

**Exit:** coverage test green with only allow-listed Electron-only channels left.

---

### Step 5 — Electron-only APIs: browser replacements

Implement in `webOverrides` (client) plus server channels where needed. Add
`cth.platformKind: 'electron' | 'web'` and hide controls that make no sense on the web.

| Electron API | Browser replacement | Where |
|---|---|---|
| `chooseFolder`, `dialog:*` | Modal folder browser using `fs:list` from the user's home, plus a paste-a-path field | new `components/FolderPicker.tsx` |
| `openExternal` | `window.open(url, '_blank', 'noopener,noreferrer')`; allow only `http(s):`/`mailto:` | client |
| `revealPath`, `openTerminalAt`, `skillsReveal`, `revealDamagedFile` | Server runs `explorer.exe /select,` / `open -R` / `xdg-open` (works because server is local) | server handler |
| `pathForFile`, `attachFiles`, `saveClipboardImage`, `importHireFiles`, `kgAddFiles` | `POST /api/upload` (multipart or base64 JSON, size cap, token required) → saves into `<userData>/uploads/<uuid>/<name>` → returns path | server + client |
| `readClipboardSync` | Not possible; return last value from async `readClipboard` cache | client |
| `windowChrome`, `confirmClose`, `cancelClose`, `onCloseRequested`, `setLoginItem`, `sleepScreen`, `graphicsRestart`, `setGraphicsMode`, updater (`update*`) | Hide in web mode; return `{ ok: false, reason: 'web' }` | client + UI guards |
| `setNotifications`, `notify` | Browser `Notification` API after permission prompt | client |
| `onPowerResume` | `document.visibilitychange` + WS reconnect | client |
| `realtime*` (voice) | Defer; hide in web mode unless user asks | — |

UI guards: search renderer for each hidden method and wrap its button/menu in
`cth.platformKind === 'electron'`. Don't remove them for Electron.

**Exit:** coverage test allow-list contains only the "hide in web mode" rows; manual pass through
Settings, Add agent, Command Center, file editor, git panel in the browser with no console errors.

---

### Step 6 — Fix the new orchestration / observability features

**6.1 Schema alignment** (`src/server/orchestration.ts`, `routes.ts`)
- Use `HiveTask` type, not `any`. Status mapping: `todo` = pending, `doing` = in progress,
  `blocked`, `done`. Workloads keyed on `assignee ?? 'unassigned'`.
- `ready` = `status === 'todo'` && all `dependsOn` tasks `done` && not approval-blocked.
- `retryHiveTask` sets `status: 'todo'`; failure is represented as `blocked` + a note (confirm with
  user whether a `failed` status should be added to `HiveTask`; if yes, update `hive.ts`, board UI
  and `test/hive-task-mutation.test.cjs`).
- `routes.ts:186, 203`: `agentId: task.assignee`.
- Add unit tests for `buildOrchestrationGraph` (cycle, ready, workload) with an in-memory hive stub.

**6.2 Real approvals (only if the user says yes — §7 Q3)**
- Instead of a parallel field, put the card in `blocked` with a `humanQA` entry
  `{ q: 'Approve <title>?' }`; that already shows in **Ask me**. Approve = answer + status `todo`.
- Retry limit: router/god checks `retries >= maxRetries` before re-queueing.

**6.3 Persist observability**
- Add table `observability_events(id TEXT PK, ts INTEGER, kind TEXT, source TEXT, agent_id TEXT,
  task_id TEXT, summary TEXT, details TEXT)` in `PersistStore` (`src/main/db.ts`), index on
  `(ts)`, `(agent_id)`, `(task_id)`. Keep the in-memory ring as a cache; cap the table at 50k rows
  with an hourly trim. Load the last 2,000 on boot.
- Also record events for the Electron build only if the user wants the dashboard there too.

**Exit:** gate green; dashboard shows correct per-agent workloads on a real hive.

---

### Step 7 — Production packaging and docs

**7.1 Server build**
- Bundle `src/server/index.ts` with esbuild (`platform: node`, `format: cjs`, externals:
  `node-pty`, `better-sqlite3`, `libsodium-wrappers`, `ws`) → `out/server/index.cjs`.
- Replace `require('../../package.json')` with an import or build-time define.

**7.2 Serve the UI from the server**
- `npm run build:web` → `dist/web`. In `httpApi`, after API routes, serve static files from
  `dist/web` (correct MIME types, `index.html` fallback for SPA routes, no directory traversal).
- On `GET /` set the `md_token` cookie (step 1.5) and drop CORS headers in production.

**7.3 Native modules (important)**
- `postinstall` runs `electron-rebuild`, so `node-pty` and `better-sqlite3` are built for
  Electron's ABI. The server runs on plain Node 22. Check: `node -e "require('better-sqlite3')"`.
  If it fails with `NODE_MODULE_VERSION` mismatch, pick one:
  - separate `server/` install dir with its own `node_modules` built for Node, or
  - load prebuilt Node binaries side by side and select by `process.versions.electron`.
  Document the chosen approach and the commands.

**7.4 Scripts**
- `"build:server"`, `"start:web": "node out/server/index.cjs"` (serves UI + API on one port,
  prints the URL, optionally opens the browser with `MD_OPEN=1`).

**7.5 Docs**
- README: "Run in the browser" section (requirements, `npm run start:web`, security model:
  loopback only, token, how to rotate).
- Record step completion in [WEB_PORT_PROGRESS.md](./WEB_PORT_PROGRESS.md), not in this file.

**Exit:** fresh clone → `npm install` → `npm run build:web; npm run build:server; npm run start:web`
→ browser works end to end; Electron `npm run dev` still works.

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

## 7. Open questions for the user (ask before the step that needs it)

1. **Before step 1:** is web mode local only (this machine, one user), or must it be reachable from
   other machines? Remote access needs TLS and real accounts, which is a separate project.
2. **Before step 3:** should web and desktop share one data dir (same office, same secrets) or stay
   separate (`~/.munder-difflin` vs Electron's userData)?
3. **Before step 6:** should retries/approvals actually hold tasks back, or stay informational?
   Should `HiveTask` get a `failed` status?
