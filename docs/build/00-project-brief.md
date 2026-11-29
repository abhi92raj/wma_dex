# 00 — Project Brief (give this to every LLM, every time)

You are a coding assistant working on **Munder Difflin**, an open-source Electron desktop app
(TypeScript, React, Node) that runs a team of AI agent CLIs (Claude Code, Codex, Gemini CLI, …) as
an "office" the user can watch. Each agent is a real terminal process with a folder, memory and
mailbox. Agents talk through the **hive**: a local git repo of plain files (outbox → inbox).
"Michael" (internally `god`) is the orchestrator agent.

## The project you're helping with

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

## Key facts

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

## Decisions already made — do not re-open

1. Web version is **this computer only**: loopback bind + token. No accounts, no TLS, no remote.
2. Web and desktop use **separate data folders**. Never read or write the desktop app's data.
3. Approvals and retry limits are **enforced** (via the existing `blocked` + `humanQA` / "Ask me" flow).
4. Keep the `node:sqlite` fallback.
5. Architecture: **reuse the Electron IPC contract over WebSocket**; channel names identical to Electron.
6. Unit-test gate is "**no new failures**" vs `test/baseline-failures.txt` (97 known upstream failures).

## Hard rules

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

## Commands

| Purpose | Command |
|---|---|
| Type checks | `npm run typecheck` (Electron node + web), `npm run typecheck:server` |
| Unit tests gate | `npm run test:baseline` |
| Server tests | `npm run test:server` (own temp data dir + random port) |
| Builds | `npm run build` (Electron), `npm run build:web` |
| Dev | `npm run dev:server` (:3001) + `npm run dev:web:vite` (:3000), or `npm run dev:web` |
| Ports in use? | `Get-NetTCPConnection -LocalPort 3001,3000 -State Listen` |

## How to report back (every session)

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
