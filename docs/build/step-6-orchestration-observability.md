# Step 6 — Fix and finish orchestration + observability

**Goal:** the new orchestration graph and observability dashboard show correct data from real
hive tasks, approvals and retry limits really hold work back (decision D6), and observability
history survives a restart.

**Can start:** 6.1 and 6.3 after step 3. 6.2 after step 4.4.3 (hive handlers moved).

**Files to give an LLM:** `00-project-brief.md`, `WEB_PORT_PROGRESS.md`, this file,
`01-setup-and-gates.md`. Source: `src/server/orchestration.ts`, `src/server/observability.ts`,
`src/server/routes.ts` (task + orchestration routes), `src/main/hive.ts` (`HiveTask` ~line 195,
`patchTask` ~line 3352), `src/main/db.ts` (`PersistStore`),
`src/renderer/src/components/ObservabilityDashboard.tsx`.

**Branch:** `git switch -c web/step-6`

---

## Known bugs to fix

| ID | Bug | Where |
|---|---|---|
| C1 | Uses statuses `pending`/`in_progress`/`running`/`failed` and field `owner`; the real task uses `todo`/`doing`/`blocked`/`done` and `assignee`. Result: every workload shows "unassigned"; `retryHiveTask` writes `status: 'pending'`, an invalid status that drops the card off the board. | `orchestration.ts`, `routes.ts` task observability calls (`agentId: task.owner`, `patch.owner`) |
| C2 | `retries`, `maxRetries`, `approvalRequired`, `approvalStatus` are stored on the card but nothing reads them. | whole feature |
| — | Observability is memory-only (2,000 events), lost on restart. | `observability.ts` |

---

## 6.1 Align with the real task schema (one session)

**First ask the user:** "Should tasks get a `failed` status, or should a failed task be `blocked` with
a note?" Record the answer as a decision in the progress log. Default if no answer: `blocked` + note
(no schema change).

1. Use the `HiveTask` type everywhere in `orchestration.ts` (no `any`).
2. Status mapping: `todo` = waiting, `doing` = in progress, `blocked`, `done`.
3. Workloads keyed on `assignee ?? 'unassigned'`; counts: todo / doing / blocked / done (+ failed if added).
4. `ready` = `status === 'todo'` and every `dependsOn` task is `done` and not waiting for approval.
5. `retryHiveTask` → `status: 'todo'`, `retries + 1`.
6. `routes.ts`: observability `agentId` uses `assignee`.
7. If the user chose a `failed` status: update `HiveTask` in `hive.ts`, the board UI column/badge, and
   `test/hive-task-mutation.test.cjs` expectations — **only** with that explicit OK.
8. Unit tests `test/orchestration.test.cjs` with an in-memory hive stub: cycle detection, ready
   calculation, workloads by assignee, retry sets `todo`, retry limit refused.

## 6.2 Enforce approvals and retry limits (one session, after 4.4.3)

Use the existing "Ask me" flow; don't build a second approval UI.

1. **Requesting approval:** setting `approvalRequired: true` on a card puts it in `blocked` and appends
   a `humanQA` entry `{ q: 'Approve "<title>"?', askedAt: <iso> }`. `HumanQA` (`hive.ts:165`) has
   no `kind` field and adding one is a schema change (ask first). It does support choices (see the
   fields after `from`) — prefer offering "Approve" / "Reject" as choices so the existing Ask me UI
   shows buttons.
2. **Approving** (from Ask me or `POST /api/orchestration/task/:id/approval`): fill the answer, set
   `approvalStatus: 'approved'`, status `todo`. **Rejecting:** answer, `approvalStatus: 'rejected'`,
   stays `blocked` with a note.
3. **Router / god:** find where tasks get picked up or re-queued (hive router / god prompt in
   `hive.ts` and the god instructions files). A task with `approvalRequired && approvalStatus !== 'approved'`
   must never be dispatched. A task with `retries >= maxRetries` must not be re-queued; it goes to
   `blocked` (or `failed`) with a note.
4. Observability: record approval requested / approved / rejected / retry-limit events (kind `task`).
5. Tests: unapproved task is not dispatched; approve → dispatched; retry limit stops re-queue.

## 6.3 Persist observability (one session)

1. In `PersistStore` (`src/main/db.ts`) add table:
   ```sql
   CREATE TABLE IF NOT EXISTS observability_events (
     id TEXT PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, source TEXT NOT NULL,
     agent_id TEXT, task_id TEXT, summary TEXT NOT NULL, details TEXT
   );
   CREATE INDEX IF NOT EXISTS idx_obs_ts ON observability_events(ts);
   CREATE INDEX IF NOT EXISTS idx_obs_agent ON observability_events(agent_id);
   CREATE INDEX IF NOT EXISTS idx_obs_task ON observability_events(task_id);
   ```
   Must work on both `better-sqlite3` and the `node:sqlite` fallback (check how `db.ts` abstracts them).
2. `ObservabilityStore.record` writes through; keeps the in-memory ring as a cache; loads the newest
   2,000 at start-up.
3. Cap at 50,000 rows; trim hourly (and at start-up).
4. `details` is JSON — **never store secrets** (strip keys named like `token`, `key`, `secret`,
   `password`, `authorization` before writing).
5. Test: record → restart server (in the test runner) → event still returned by
   `/api/observability/activity`.

## 6.4 Dashboard check

- Labels distinguish **recorded** vs **estimated** numbers.
- Workloads show real agent names.
- Empty states read well (no hive yet, no events yet).
- Uses `DESIGN.md` tokens; Arabic/RTL doesn't break the layout (the i18n tests check that strings are
  translatable — add keys rather than hard-coded English).

---

## Done when

- [ ] All gates pass; new tests pass.
- [ ] QA checklist §8 passes on a real temp hive; results recorded.
- [ ] Decision about `failed` status recorded.
- [ ] `WEB_PORT_PROGRESS.md` updated.
