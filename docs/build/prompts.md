# Prompts — copy, fill in the `<…>`, paste into any LLM

Always attach (or paste) `docs/build/00-project-brief.md` and `docs/build/progress.md` first.

---

## 1. Start a step

```
You are working on the Munder Difflin web port. I've attached:
- 00-project-brief.md (project context and hard rules — follow them exactly)
- progress.md (current status and the last handoff note)
- <step file, e.g. step-3-office-engine.md>
- repo-guide.md + repo-map.md (how to find code without scanning — use them before any search)
- 01-setup-and-gates.md (commands and the gates every step must pass)

Do only sub-step <n.m> from the step file. Before writing code:
1. Tell me which source files you need to read (or read them if you have file access).
2. Give me a short plan (files to change, what changes, how you'll test it).
3. Wait for my OK.

Then implement it, run all gates in 01-setup-and-gates.md §4 (or give me the exact commands and
wait for the output), and finish with the report format from the brief. Update
progress.md (status, decisions, handoff note).

If something in the step file is wrong or out of date, stop and tell me instead of guessing.
```

## 2. Continue after a break / new session

```
Continue the Munder Difflin web port. Attached: 00-project-brief.md, progress.md,
<step file>. Read the latest handoff note in progress.md §6. Check the repo state
(`git status`, `git log --oneline -5`) and tell me:
- what the last session finished,
- anything half-done or uncommitted,
- the exact next sub-step.
Then wait for my OK before changing anything.
```

## 3. Chat-only LLM (can't read files or run commands)

```
You can't access my computer, so work like this:
- Ask me for specific files by path (I'll paste them).
- Give me complete code for each changed file, or unified diffs with enough context to apply.
- Give me the exact PowerShell commands to run, and wait for the output before claiming success.
Follow 00-project-brief.md exactly. Work on sub-step <n.m> of <step file>.
```

## 4. Review a finished step (use a different LLM if you can)

```
Review this change to the Munder Difflin web port as a strict senior reviewer.
Attached: 00-project-brief.md, <step file>, and the diff (`git diff main...web/step-<n>`).

Check, and cite file:line for each finding:
1. Does it do what sub-step <n.m> asks — no more, no less?
2. Could it change Electron/desktop behaviour? (moved code must be behaviour-identical)
3. Security: token/Origin/Host/JSON checks intact? path containment kept? secrets never logged/returned?
4. Silent failures: anything returning undefined/empty instead of an error?
5. Channel names identical to Electron?
6. Tests: do they test the real behaviour? any test edited to pass?
7. Was progress.md updated accurately?

List only real problems, most severe first, each with a concrete failure scenario. Say "no
issues found" if there are none. Don't rewrite the code.
```

## 5. QA run

```
Act as QA for the Munder Difflin web port. Attached: qa-checklist.md and progress.md.
Steps completed: <list>. Test mode: <web-dev | web-prod | electron>.

Go through every checklist item whose Step is completed. For each: what you did, what happened,
pass/fail. Use a throwaway data dir and hive. Treat any browser console error as a failure.
For each failure, write a bug report using the template at the end of the checklist (remove tokens
and keys from any logs). Finish with a summary table: section, passed, failed, skipped.
```

## 6. Something broke — diagnose without guessing

```
<paste the exact error / failing gate output>

This happened after <what changed>. Using 00-project-brief.md rules:
1. Find the root cause — show me the evidence (file:line, log lines). No guessing.
2. Propose the smallest fix.
3. Don't edit tests, don't weaken security, don't run a plain `npm install`.
Wait for my OK before changing files.
```

## 7. End of session handoff

```
We're stopping here. Update progress.md:
- §1 status table for this step,
- §3 known failures if anything changed,
- §4 any decision made this session,
- §6 a new handoff note at the top using the template (Done / Verified / Not verified / Next / Watch out).
Run `npm run docs:bundle`, then commit with message `web: step <n.m> <summary>` (or give me the commands). Then show me the note.
```
