# Step 4 — Shared IPC contract (every desktop feature callable from the browser)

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

**Files to give an LLM:** `00-project-brief.md`, `WEB_PORT_PROGRESS.md`, this file,
`01-setup-and-gates.md`. Source: `src/preload/index.ts`, `src/renderer/src/api/client.ts`,
`src/server/wsServer.ts`, `src/server/index.ts`, `src/main/office/startOffice.ts` (from step 3), and
for each sub-task the handler block in `src/main/index.ts` (find with
`Select-String src\main\index.ts -Pattern "ipcMain\.(handle|on)\('<prefix>:"`).

**Branch:** `git switch -c web/step-4` (or one branch per sub-task: `web/step-4.4.3`).
**Size:** very large. **One sub-task per LLM session.** Order: 4.1 → 4.2 → 4.3 → 4.5 → 4.4.x … → 4.6.

---

## 4.1 Transport-agnostic preload (one session)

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

## 4.2 Browser transport (one session)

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

## 4.3 Server IPC registry (one session)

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

## 4.5 Coverage guard test (do before 4.4, one session)

`test/ipc-coverage.test.cjs`:
1. Parse `src/preload/cthApi.ts` for every `t.invoke('<channel>'`, `t.send('<channel>'` (and template
   channels like `` `pty:data:${id}` `` → treat as prefix `pty:data:`).
2. Parse `src/main/ipc/*.ts` for `ipc.handle('<channel>'` / `ipc.on('<channel>'`.
3. List channels with no shared handler, minus `ELECTRON_ONLY` (allow-list for step 5) and minus a
   `NOT_YET_MOVED` list that starts with everything and **shrinks** in each 4.4 sub-task.
4. Fail if a channel is in neither list, or if a channel is listed but already handled (keeps the
   lists honest).

## 4.4 Move handler groups (12 sub-tasks, one per session)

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

## 4.6 Clean up (one session)

- `client.ts` contains only: transport, token/reconnect, `webOverrides`.
- REST routes in `routes.ts` that duplicate RPC channels: keep the ones used by `test/server-*.mjs`
  and the observability/orchestration/templates features; delete the rest (and update those tests
  to use RPC if needed).
- `NOT_YET_MOVED` is empty. `ELECTRON_ONLY` contains only step-5 channels.

---

## Done when

- [ ] Coverage test green; `NOT_YET_MOVED` empty.
- [ ] All gates pass.
- [ ] Every smoke test in the table done in the browser, results in the handoff notes.
- [ ] Browser console: no "unknown method" errors on Settings, Add agent, Command Center, file editor,
      git panel (except Electron-only items for step 5).
- [ ] QA checklist §3, §5–§7, §9–§13 tried; results recorded.
- [ ] `WEB_PORT_PROGRESS.md` updated after **every** sub-task.

## Traps

- `ipcRenderer.on` listeners receive `(event, ...args)`; keep that shape in the WS transport or every
  listener breaks by one argument.
- Some preload methods do work locally (no IPC). Keep them as-is in `cthApi.ts`.
- `sendSync` (if used anywhere) can't work over WS — list it and ask before changing behaviour.
- Handlers that assume a single window (`liveWebContents()`) need a decision: broadcast to all tabs or
  reply to the caller. Default: events → broadcast; replies → caller.
