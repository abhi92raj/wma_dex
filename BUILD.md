# BUILD.md — How to build the Munder Difflin web version

This is the **master guide**. It tells you (the person running the build) what to do, in what
order, and how to hand each piece of work to an AI coding assistant (Claude, ChatGPT/Codex,
Gemini, Cursor, Copilot, or any other LLM).

**Everything** for the web build lives in one folder, [`docs/build/`](docs/build/): the brief,
setup, step instructions, prompts, live progress log, QA checklist and the original review. Each
file is **self-contained**: give an LLM that one file plus the project brief and it has what it needs.

Prefer a single file? [`docs/build/ALL-IN-ONE.md`](docs/build/ALL-IN-ONE.md) contains all of them
in order — upload that one file to any LLM (see §7).

---

## 1. What we're building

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

## 2. The files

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

## 3. Order of work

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

## 4. How to run one step with any LLM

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

## 5. Rules every LLM must follow (summary)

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

## 6. Definition of done (whole project)

- [ ] Every gate in `01-setup-and-gates.md` §4 passes.
- [ ] `npm run start:web` on a fresh clone serves the app in the browser on one port.
- [ ] All sections of `docs/build/qa-checklist.md` pass in Chrome and Edge (Firefox nice to have).
- [ ] Desktop regression section (QA §15) passes.
- [ ] README has a "Run in the browser" section.
- [ ] `docs/build/progress.md` shows every step "Done (verified)".

---

## 7. The single-file bundle (`ALL-IN-ONE.md`)

`docs/build/ALL-IN-ONE.md` is **generated** from this file and every file in `docs/build/`, in
reading order, with a table of contents. Use it when an LLM takes one upload more easily than many
files (ChatGPT/Gemini web, a project knowledge base, etc.).

- **Regenerate it** after any doc changes, and always after `progress.md` is updated:
  `npm run docs:bundle`
- **Never edit it by hand** — edit the source file, then regenerate.
- It's large; for a single step, the brief + progress + that step's file is cheaper and sharper.
