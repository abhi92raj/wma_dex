# Web Port — Progress Log

The single place for **status**. The plan ([WEB_PORT_PLAN.md](./WEB_PORT_PLAN.md)) holds
instructions only; don't write status into it. Update this file at the end of every work session.

---

## 1. Status by step

| Step | Title | Status | Exit gate | Notes |
|---|---|---|---|---|
| 0 | Baseline and tooling | Partly done | Partial | 0.1 git deferred (git not installed). 0.3 web typecheck still fails on `electron` import in preload. |
| 1 | Security | Done (reported) | `test:server` security 5/5 | Re-verify with QA checklist §1 once git baseline exists. |
| 2 | Terminals | Done (reported) | `test:server` PTY test passes | Manual browser check (type `dir`, refresh) not recorded. |
| 3 | Office engine on server | **Blocked** | — | Do not start until blockers B-ENV-1 and B-ENV-2 are cleared (see §2). |
| 4 | Shared IPC contract | Not started | — | |
| 5 | Browser replacements | Not started | — | |
| 6 | Orchestration / observability fixes | Not started | — | Needs answer to open question 3. |
| 7 | Packaging and docs | Not started | — | |

Status values: Not started · In progress · Done (reported) · Done (verified) · Blocked.
"Verified" means the exit gate **and** the matching QA checklist sections passed and were recorded.

---

## 2. Environment blockers (fix before step 3)

Step 3 and 4 refactor the 8,400-line `src/main/index.ts`. Without these, there's no safety net.

| ID | Problem | Effect | Fix | Owner |
|---|---|---|---|---|
| B-ENV-1 | `git` is not installed on this machine | No checkpoints or diffs; can't roll back a bad refactor; `test/worktree-deps.test.cjs` fails | Install Git for Windows, restart terminal, then do plan step 0.1 (`git init`, baseline commit) | User |
| B-ENV-2 | `electron` devDependency not installed (its install needs git, via `@electron/node-gyp`) | `npm run typecheck:node` and Electron launch can't run, so the **"Electron must keep working" rule can't be checked** | After B-ENV-1: `npm install`, then confirm `npm run typecheck` and `npm run dev` work | Agent |
| B-ENV-3 | Project lives under OneDrive (`Documents\…`) | OneDrive sync fights with `node_modules`, `.git`, SQLite and file watchers: locked files, slow installs, sync conflicts | Move the repo to a non-synced folder (e.g. `C:\dev\munder-difflin`) or pause OneDrive sync for it | User |

---

## 3. Known failures (baseline)

Failures that existed before the current step. A gate "passes" if nothing **new** fails.
Each entry: exact test, error, first seen, whether it's ours.

| Test | Error | First seen | Pre-existing? | Plan |
|---|---|---|---|---|
| `test/agent-provider.test.cjs` | assertion `'-i' !== '-p'` | Step 0 | Yes (upstream) | Leave; note upstream |
| `test/worktree-deps.test.cjs` | `ENOENT` spawning `git` | Step 0 | Environment | Fixed by B-ENV-1 |
| `test/agent-token-cap.test.cjs` | needs `electron` module | Step 0 | Environment | Fixed by B-ENV-2 |
| `npm run typecheck:node` | missing `electron` types | Step 0 | Environment | Fixed by B-ENV-2 |
| `npm run typecheck:web` | `src/preload/index.ts` imports `electron` | Step 0 | Environment + design | Fixed by B-ENV-2 now; removed for good in step 4.1 |

To refresh this list: run `npm run test:focused` and record every `not ok` line.

---

## 4. Decisions

Record every choice that a later agent might otherwise re-open. Newest at the bottom.

| # | Date | Decision | Why | Decided by |
|---|---|---|---|---|
| D1 | 2026-11-28 | Reuse the Electron IPC contract over a WS transport, not hand-written REST per call | 221 handlers / 427 API keys; one contract avoids drift | Plan |
| D2 | 2026-11-28 | Server binds loopback only; token + JSON-only + Origin/Host checks | Server can spawn processes and write files | Plan |
| D3 | 2026-11-28 | SQLite: `node:sqlite` fallback when `better-sqlite3` won't load under plain Node | Native module built for Electron ABI | Agent (step 0–2) — **confirm with user**, record the Node version requirement |
| D4 | | Web mode local only, or remote? (plan §7 Q1) | | **Open — ask user** |
| D5 | | Shared or separate data dir for web vs desktop (plan §7 Q2) | | **Open — ask user before step 3** |
| D6 | | Retries/approvals enforced? `failed` status? (plan §7 Q3) | | **Open — ask user before step 6** |

---

## 5. Plan corrections

If reality differs from the plan (line numbers moved, a function doesn't exist, a step was split),
note it here **and** fix the plan text, so the next agent isn't misled.

| Date | Plan section | What changed |
|---|---|---|
| 2026-11-28 | §3 "Minor" | Several items (duplicate `setExitHandler`, unused imports) were fixed in step 0 but are still listed. Next agent: strike them through or delete. |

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

### 2026-11-28 — review session — steps 0–2 (reported by previous agent)
Done:        Server typecheck fixed; `test:server` runner; security layer (`security.ts`, token,
             Content-Type, Origin/Host, WS upgrade auth); PTY channel fix; scrollback buffer + replay.
Verified:    Previous agent reports `npm run test:server` 17/17. Not re-run in this session.
Not verified:Electron build (B-ENV-2); manual browser terminal check; QA checklist §1, §5.
Next:        Clear B-ENV-1/2/3, record the baseline commit, re-run all gates, fill §3 accurately,
             then ask D5 and start step 3.1.
Watch out:   Don't start step 3 without git — it's a large, risky refactor of `src/main/index.ts`.
