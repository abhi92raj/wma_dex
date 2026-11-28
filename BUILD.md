# BUILD.md — How to build the Munder Difflin web version

This is the **master guide**. It tells you (the person running the build) what to do, in what
order, and how to hand each piece of work to an AI coding assistant (Claude, ChatGPT/Codex,
Gemini, Cursor, Copilot, or any other LLM).

All detailed instructions live in [`docs/build/`](docs/build/). Each file there is
**self-contained**: you can give an LLM that one file plus the project brief, and it has
everything it needs.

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

| File | What it is | Give it to an LLM? |
|---|---|---|
| **BUILD.md** (this file) | Master guide and order of work | Optional |
| [`docs/build/00-project-brief.md`](docs/build/00-project-brief.md) | Project context, architecture, hard rules, commands. **Always include this.** | **Always** |
| [`docs/build/01-setup-and-gates.md`](docs/build/01-setup-and-gates.md) | Machine setup, safe package installs, the checks every step must pass | With any step, or on a new machine |
| [`docs/build/02-verify-steps-0-2.md`](docs/build/02-verify-steps-0-2.md) | Hand-check the finished security + terminal work | Task |
| [`docs/build/step-3-office-engine.md`](docs/build/step-3-office-engine.md) | Run the agent engine on the server | Task |
| [`docs/build/step-4-shared-ipc.md`](docs/build/step-4-shared-ipc.md) | Make every desktop feature callable from the browser | Task (split into 12 sub-tasks) |
| [`docs/build/step-5-browser-replacements.md`](docs/build/step-5-browser-replacements.md) | Browser versions of desktop-only features (folder picker, uploads…) | Task |
| [`docs/build/step-6-orchestration-observability.md`](docs/build/step-6-orchestration-observability.md) | Fix and finish the orchestration + observability features | Task |
| [`docs/build/step-7-packaging.md`](docs/build/step-7-packaging.md) | One-command production build and docs | Task |
| [`docs/build/prompts.md`](docs/build/prompts.md) | Copy-paste prompts: start a step, continue, review, QA, handoff | You |
| [`docs/WEB_PORT_PROGRESS.md`](docs/WEB_PORT_PROGRESS.md) | **Live status**: what's done, known failures, decisions, handoff notes | **Always** (so the LLM knows where things stand) |
| [`docs/WEB_QA_CHECKLIST.md`](docs/WEB_QA_CHECKLIST.md) | Feature-by-feature test checklist | For QA runs |
| [`docs/WEB_PORT_PLAN.md`](docs/WEB_PORT_PLAN.md) | Original review: findings and background | Reference only |
| [`CLAUDE.md`](CLAUDE.md) | Same rules as the project brief, auto-loaded by Claude Code | Automatic for Claude Code |

---

## 3. Order of work

| # | Task | File | Status (see progress log) | Needs |
|---|---|---|---|---|
| 0–2 | Baseline, security, terminals | — | Done | — |
| A | Move the repo out of OneDrive | `01-setup-and-gates.md` §3 | **You** | Close VS Code first |
| B | Hand-check steps 0–2 | `02-verify-steps-0-2.md` | Not done | A browser |
| 3 | Agent engine on the server | `step-3-office-engine.md` | Next | B done |
| 4 | Shared IPC contract (12 sub-tasks, one per session) | `step-4-shared-ipc.md` | — | Step 3 |
| 5 | Browser replacements | `step-5-browser-replacements.md` | — | Step 4 |
| 6 | Orchestration + observability | `step-6-orchestration-observability.md` | — | Step 4 (6.1 can start after step 3) |
| 7 | Packaging + docs | `step-7-packaging.md` | — | Steps 4–6 |
| QA | Full QA pass | `docs/WEB_QA_CHECKLIST.md` | — | After each step + before release |

**One step (or sub-step) per LLM session.** Small, finished pieces beat one huge half-done change.

---

## 4. How to run one step with any LLM

1. **Check status.** Open `docs/WEB_PORT_PROGRESS.md`; find the next step and read the last
   handoff note.
2. **Make a checkpoint.** In a terminal in the repo: `git status` (should be clean), then
   `git switch -c web/step-<n>` (a branch per step makes it easy to throw work away).
3. **Give the LLM these files** (attach or paste, in this order):
   1. `docs/build/00-project-brief.md`
   2. `docs/WEB_PORT_PROGRESS.md`
   3. the step file (e.g. `docs/build/step-3-office-engine.md`)
   4. `docs/build/01-setup-and-gates.md` (if the LLM will run commands)
4. **Paste the "Start a step" prompt** from `docs/build/prompts.md`.
5. **If the LLM can't read your files itself** (a chat-only tool), it will ask for specific files;
   paste them. The step files list exactly which source files are needed.
6. **When it says it's done, run the gates yourself** (`01-setup-and-gates.md` §4). Don't accept
   "done" without them.
7. **Review**: optionally give a *different* LLM the "Review a step" prompt with the diff
   (`git diff main`).
8. **Record**: make sure `docs/WEB_PORT_PROGRESS.md` has the status update and handoff note.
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
8. **Always update `docs/WEB_PORT_PROGRESS.md`** at the end of a session.

---

## 6. Definition of done (whole project)

- [ ] Every gate in `01-setup-and-gates.md` §4 passes.
- [ ] `npm run start:web` on a fresh clone serves the app in the browser on one port.
- [ ] All sections of `docs/WEB_QA_CHECKLIST.md` pass in Chrome and Edge (Firefox nice to have).
- [ ] Desktop regression section (QA §15) passes.
- [ ] README has a "Run in the browser" section.
- [ ] `docs/WEB_PORT_PROGRESS.md` shows every step "Done (verified)".
