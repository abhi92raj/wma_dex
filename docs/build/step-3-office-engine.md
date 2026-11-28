# Step 3 — Run the agent engine (the "office") on the web server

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

## Constraints for this step

- Electron behaviour must not change. Same calls, same order, same timing.
- The office must only use the **web** data dir and the hive the user chose in the web onboarding.
  Never the desktop app's data (decision D5).
- No IPC handlers move in this step (that's step 4). Only the **start-up sequence**.

---

## 3.1 Map the start-up sequence (read-only)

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

## 3.2 Extract `startOffice`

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

## 3.3 Use it from Electron

- In `src/main/index.ts`, replace the moved block with a call to `startOffice(...)` at the
  original spot. Handle the second `startRouter()` path (8193) the same way it worked before.
- Gates must pass, especially `npm run test:baseline` (no new failures) and `npm run build`.
- Electron launch can't be checked on this machine without breaking the web server (see brief).
  Say so in the report; list what you checked instead (build, unit tests, careful diff review).

## 3.4 Use it from the server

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

## 3.5 Test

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

## 3.6 Manual check

```powershell
$env:MD_DATA_DIR = "$env:TEMP\md-step3"; npm run dev:web
```

Open the printed URL, complete onboarding with a **new temp folder**, then:
- Michael's desk appears; his terminal starts (needs at least one engine CLI installed and signed in).
- Send Michael a request from the UI → `inbox/` of god gets the message.
- Restart the server → office starts again on its own.

Many UI parts will still be blank — that's step 4. Only the engine is in scope here.

---

## Done when

- [ ] All gates pass (`01-setup-and-gates.md` §4).
- [ ] `test/server-hive.test.mjs` passes.
- [ ] Manual check above done and written in the handoff note.
- [ ] `progress.md` updated: step 3 status, any `OfficeHost` methods added (list them), handoff.
- [ ] Committed on `web/step-3`.

## Traps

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
