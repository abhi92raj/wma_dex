# 02 — Verify Steps 0–2 (security + terminals)

**Goal:** confirm by hand that the finished work really works in a browser, and record it.
Automated tests already pass (17/17); this is the human/browser check they can't do.

**Who:** you, or an LLM that can drive a browser. About 20 minutes.
**Files to give an LLM:** `00-project-brief.md`, this file, `01-setup-and-gates.md`.

---

## 1. Start

```powershell
$env:MD_DATA_DIR = "$env:TEMP\md-verify"
npm run dev:web
```

Open the printed `http://localhost:3000/?token=…` URL in Chrome or Edge. Keep DevTools open
(Console + Network).

## 2. Security checks

| # | Do | Expected |
|---|---|---|
| S1 | Look at the address bar after load | `?token=` is gone |
| S2 | In a second terminal: `Invoke-WebRequest http://127.0.0.1:3001/api/config` | 401 |
| S3 | `Invoke-WebRequest http://127.0.0.1:3001/api/health` | 200 |
| S4 | `Invoke-WebRequest -Method Post http://127.0.0.1:3001/api/pty/list -ContentType text/plain -Body '{}' -Headers @{Authorization="Bearer $(Get-Content $env:MD_DATA_DIR\.api-token)"}` | 415 |
| S5 | Same as S2 but with the Bearer header and `-Headers @{Origin='https://evil.example'; Authorization=…}` | 403 |
| S6 | Network tab → the `/ws` request | Status 101; request has the token |
| S7 | Open `http://localhost:3000/` in a **private window** (no token) | API calls fail with 401; nothing sensitive shown |
| S8 | `Get-NetTCPConnection -LocalPort 3001 -State Listen` | LocalAddress is `127.0.0.1`, not `0.0.0.0` |
| S9 | Server console output | No token, key or secret printed except the one startup URL |

## 3. Terminal checks

Agents can't start yet (that's step 3), so use the API to spawn a plain shell:

```powershell
$t = Get-Content "$env:MD_DATA_DIR\.api-token"
$h = @{ Authorization = "Bearer $t" }
Invoke-RestMethod -Method Post http://127.0.0.1:3001/api/pty/spawn -Headers $h -ContentType application/json `
  -Body (@{ id='verify-1'; cwd=$env:TEMP; command='cmd.exe'; args=@(); cols=100; rows=30 } | ConvertTo-Json)
```

| # | Do | Expected |
|---|---|---|
| T1 | If the UI has a way to open terminal `verify-1`, open it; otherwise in DevTools console: `cth.onPtyData('verify-1', d => console.log(d))` then `cth.writePty('verify-1', 'echo hello\r')` | `hello` appears |
| T2 | Reload the page, subscribe again | Earlier output replayed (scrollback) |
| T3 | Close the tab 10 s, write `echo while-away\r` via API (`/api/pty/write`), reopen | `while-away` visible after replay |
| T4 | `Invoke-RestMethod http://127.0.0.1:3001/api/pty/verify-1/scrollback -Headers $h` | Contains `hello` |
| T5 | Kill: `/api/pty/kill` with `{ id: 'verify-1' }` | Exit event received (`pty:exit:verify-1`) |

## 4. Record

Add to `docs/WEB_PORT_PROGRESS.md`:
- §1 table: steps 1 and 2 → "Done (verified)" if all pass.
- §6 handoff note with the results table (S1–S9, T1–T5) and any failures.
- Also tick the matching items in `docs/WEB_QA_CHECKLIST.md` §1 and §5 for your test-run record.

Any failure → don't start step 3; fix it first (it's a step 1/2 bug).
