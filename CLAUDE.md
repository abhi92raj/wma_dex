# CLAUDE.md — rules for agents working in this repo

Munder Difflin is an Electron app (React renderer + Node main process) that runs an office of AI
agent CLIs. The current project is **porting it to run in a browser** with a local Node server,
without breaking the Electron build.

## Read first, every session

1. [docs/build/progress.md](docs/build/progress.md) — where things stand, known failures,
   decisions already made, the last handoff note. **Start here.**
2. [BUILD.md](BUILD.md) — master guide and order of work; then the step file you're on in
   [docs/build/](docs/build/) (self-contained instructions, the source of truth) and
   [docs/build/00-project-brief.md](docs/build/00-project-brief.md) (same rules as this file, for other LLMs).
3. [docs/build/qa-checklist.md](docs/build/qa-checklist.md) — what "working" means, per feature.
4. [docs/build/review-and-architecture.md](docs/build/review-and-architecture.md) — original review and architecture (background).
5. [docs/build/repo-guide.md](docs/build/repo-guide.md) + [docs/build/repo-map.md](docs/build/repo-map.md) —
   **before any code search**: what never to open, line indexes for the big files, search recipes.
   Search [docs/build/repo-files.md](docs/build/repo-files.md) to find a file by purpose; never read it whole.
6. Background only when needed: `docs/ARCHITECTURE.md`, `HIVE.md`, `SPEC.md`, `DESIGN.md`.

## Hard rules

- **One plan step (or sub-step) at a time**, in order. Don't start the next one until its exit gate
  passes. Don't do work from later steps "while you're there".
- **Electron must keep working.** Extracting code from `src/main/index.ts` must be
  behaviour-preserving. If you can't verify Electron (see known blockers in the progress log),
  say so in the handoff note — don't claim it works.
- **Don't weaken security** in `src/server/security.ts`, `httpApi.ts`, `wsServer.ts`: token auth,
  `application/json` only, Origin/Host checks, loopback bind. No "temporary" bypasses, no
  `Access-Control-Allow-Origin: *`, no disabling checks to make a test pass.
- **Never log or return secrets** (API keys, Slack tokens, `.api-token`, `.secret-key`).
  `GET /api/config` must stay redacted; add any new secret field to the redaction list.
- **No silent fallbacks.** An unhandled IPC/RPC call must fail loudly (error + console warning),
  never return `undefined` as if it worked.
- **Channel names match Electron byte for byte** (`pty:data:<id>`, `hive:agentSpawned`, …).
  Never invent a web-only name for an existing event.
- **Don't edit tests to make them pass.** Fix the code. If a test is wrong, explain why in the
  progress log and get the user's OK first.
- **Don't add dependencies** without a reason recorded in the progress log decision table.
  Native modules (`node-pty`, `better-sqlite3`) need extra care: they're built for Electron's ABI.
- **Use a throwaway data dir and hive** for manual testing (`MD_DATA_DIR`, temp `harnessHome`).
  Never point tests at the user's real `~/.munder-difflin` office.
- **Ask the user** before: decisions listed under "Open questions" in the plan, deleting files you
  didn't create, changing the task schema (`HiveTask`), or anything that affects the desktop app's
  data on disk.

## Commands (Windows PowerShell 5.1 — no `&&`; use `;` and `if ($?) { }`)

| Purpose | Command |
|---|---|
| Electron typecheck | `npm run typecheck` |
| Server typecheck | `npm run typecheck:server` |
| Unit tests (gate: no new failures vs `test/baseline-failures.txt`) | `npm run test:baseline` |
| Electron build compiles | `npm run build` |
| Server tests (isolated temp data dir + port) | `npm run test:server` |
| Dev server / web UI | `npm run dev:server` (:3001), `npm run dev:web:vite` (:3000), or `npm run dev:web` |
| Electron app | `npm run dev` |

**Installing packages:** never run a plain `npm install` — its postinstall rebuilds `node-pty` for
Electron and breaks the web server. Follow `docs/build/progress.md` §2a, and always use
`--save`/`--save-dev`.

**Don't launch the Electron app** (`npm run dev`) against the default profile: the user has the
desktop app installed with a real office.

Before starting a server, check ports: `Get-NetTCPConnection -LocalPort 3001,3000 -State Listen`.
Stop servers you started when you're done.

## Where things live

| Area | Path |
|---|---|
| Web server (new) | `src/server/` — `index.ts` boot, `httpApi.ts`, `wsServer.ts`, `security.ts`, `routes.ts`, `scrollback.ts` |
| Browser bridge (new) | `src/renderer/src/api/client.ts` (installs `window.cth` outside Electron) |
| Electron main (8.4k lines, being split) | `src/main/index.ts` → extract to `src/main/office/`, `src/main/ipc/<group>.ts` |
| Electron preload (IPC contract) | `src/preload/index.ts` → extract to `src/preload/cthApi.ts` |
| Host-agnostic core | `src/core/` (`host.ts`, `paths.ts`, `secrets.ts`, `hookServer.ts`) |
| Hive (messages, tasks, git) | `src/main/hive.ts` — `HiveTask` statuses: `todo` `doing` `blocked` `done` |

## Definition of done (for any sub-step)

1. Exit gate in the plan passes; paste the actual command output summary in the progress log.
2. A test covers the new behaviour (server tests go in `test/server-*.test.mjs`).
3. Relevant QA checklist items tried by hand, results noted.
4. Progress log updated: status table, any new decision, any new known failure, handoff note. Then `npm run docs:bundle`.
5. Committed (once git is available) with message `web: step <n.m> <summary>`.

## Reporting

- Report what you verified and how. Say plainly what you couldn't verify and why.
- If a gate fails because of a pre-existing problem, record it under "Known failures" with the
  exact test name and error, and don't hide it behind "mostly passing".
