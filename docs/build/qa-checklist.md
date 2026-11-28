# Web Port — QA Feature Checklist

Companion to [review-and-architecture.md](./review-and-architecture.md). Use this to test the browser version
against the desktop (Electron) app after each plan step and before any release.

## How to use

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

## Test run record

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

## 0. Automated checks (run first)

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | `npm run typecheck` | Exit 0 | 0 |
| [ ] | `npx tsc --noEmit -p tsconfig.server.json` | Exit 0 | 0 |
| [ ] | `npm run test:focused` | All pass | 0 |
| [ ] | `npm run test:server` | All pass (API, security, PTY, hive) | 0–3 |
| [ ] | `test/ipc-coverage.test.cjs` | No missing channels outside the Electron-only list | 4 |

## 1. Security *(Web only)*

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

## 2. Startup and onboarding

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

## 3. Agents (hire, edit, remove)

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

## 4. Engines and CLI setup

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

## 5. Terminals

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

## 6. Michael and the hive (core loop)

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

## 7. Task board (Command Center)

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

## 8. Orchestration and observability *(new features)*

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

## 9. Guard rails

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Pause / resume an agent | Agent stops / continues | 4 |
| [ ] | Halt an agent | Process stopped | 4 |
| [ ] | Steer an agent (send instruction mid-task) | Instruction lands | 4 |
| [ ] | Circuit breaker: agent loops or errors repeatedly | Breaker trips; agent paused; UI shows state | 3, 4 |
| [ ] | Office cost cap reached | Work stops; user notified | 3 |

## 10. Memory and knowledge

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Memory status | Shows enabled / model | — |
| [ ] | Search shared memory | Relevant results | — |
| [ ] | Per-agent memory view | Shows that agent's notes | 4 |
| [ ] | Knowledge: add text | Doc listed | — |
| [ ] | Knowledge: add files (web: upload) | Doc listed; searchable | 5 |
| [ ] | Knowledge search | Correct hits | — |
| [ ] | Delete knowledge doc | Gone from list and search | — |

## 11. Files, editor and git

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

## 12. Settings, keys and integrations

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

## 13. Triggers, schedules and integrations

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

## 14. Browser replacements for desktop-only features *(Web only)*

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | `platformKind` | `web` in browser, `electron` in desktop | 5 |
| [ ] | Window controls, login item, sleep screen, graphics restart, updater | Hidden in web mode | 5 |
| [ ] | Folder picker modal | Navigate dirs, pick, paste a path | 5 |
| [ ] | Drag a file onto the app / attach a file | Uploaded; agent receives the server path | 5 |
| [ ] | Paste an image from clipboard | Saved; path given to agent | 5 |
| [ ] | External links | Open in new tab; `javascript:` / `file:` links blocked | 5 |
| [ ] | Close tab while agents run | Agents keep running on the server | 3 |

## 15. Desktop regression *(Electron only — run every step)*

| ✓ | Check | Expected |
|---|---|---|
| [ ] | `npm run dev` starts; floor loads | Same as before the port |
| [ ] | Hire agent, terminal works, Michael routes a message | Works |
| [ ] | Native folder dialog, reveal in Finder/Explorer | Works |
| [ ] | Window controls, close confirmation, auto-update check | Works |
| [ ] | `npm run dist` for the current OS | Installer builds and runs |

## 16. Packaging *(Web prod)*

| ✓ | Check | Expected | Step |
|---|---|---|---|
| [ ] | Fresh clone → install → `build:web` → `build:server` → `start:web` | Works with no manual fixes | 7 |
| [ ] | Native modules load under plain Node | No `NODE_MODULE_VERSION` error | 7 |
| [ ] | One port serves UI and API | Yes; no CORS headers in responses | 7 |
| [ ] | Deep link / page refresh on a sub-route | Loads (SPA fallback) | 7 |
| [ ] | Static path traversal (`/../package.json`) | 404 | 7 |
| [ ] | `Ctrl+C` on server | Clean shutdown; agent processes stopped | 7 |

## 17. Cross-browser and performance *(Web only)*

| ✓ | Check | Expected |
|---|---|---|
| [ ] | Chrome, Edge, Firefox (latest) | Core loop (sections 5–7) works in each |
| [ ] | Safari (macOS) | Core loop works |
| [ ] | 10 agents running | Floor animation smooth; terminals responsive |
| [ ] | 1-hour soak with agents active | No memory growth in browser or server beyond ~2× start |
| [ ] | Window narrow (1024 px) and large (2560 px) | Layout usable |

---

## Bug report template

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
