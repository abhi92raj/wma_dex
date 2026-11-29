# 01 — Setup, Safe Installs and Gates

Use this on a new machine, after moving the repo, or whenever an LLM will run commands.

---

## 1. Requirements

| Tool | Version | Check |
|---|---|---|
| Windows 11 (also works on macOS/Linux with shell changes) | — | — |
| Node.js | 22.5+ (tested on 24.19) | `node -v` |
| npm | 10+ (tested on 12.0) | `npm -v` |
| Git for Windows | 2.40+ | `git --version` (open a **new** terminal after installing) |
| C/C++ build tools | VS Build Tools ("Desktop development with C++") | needed only if an Electron `better-sqlite3` prebuild is unavailable |
| Optional: Windows Developer Mode | — | lets 13 symlink unit tests run |

---

## 2. Installing packages safely

The project's `postinstall` rebuilds only `better-sqlite3` for Electron. `node-pty` uses a Node-API
prebuild that works under both runtimes; the web server uses built-in `node:sqlite` on Node 22.5+.
The Electron rebuild may require C++ build tools if no matching prebuild is available. One dependency
(`@electron/node-gyp`) is fetched from GitHub over SSH, and npm 12 refuses git dependencies by default.

PowerShell, from the repo root:

```powershell
$env:GIT_CONFIG_COUNT='2'
$env:GIT_CONFIG_KEY_0='url.https://github.com/.insteadOf'; $env:GIT_CONFIG_VALUE_0='ssh://git@github.com/'
$env:GIT_CONFIG_KEY_1='url.https://github.com/.insteadOf'; $env:GIT_CONFIG_VALUE_1='git@github.com:'

# install what package.json already lists (runs selective postinstall):
npm install --no-audit --no-fund --allow-git=all

# add a new package (always save it, or the next install deletes it):
npm install --save-dev --no-audit --no-fund --allow-git=all <package>
```

After an install, confirm the web server's native module still loads:

```powershell
node -e "require('node-pty'); console.log('node-pty OK under Node')"
```

The server uses built-in `node:sqlite`; do not use `npm rebuild node-pty` because its shared Node-API prebuild already works in both runtimes.

**Fresh clone only** (no `node_modules` yet): run the normal install above so postinstall prepares
`better-sqlite3` for Electron, and fetch the Electron binary with `node node_modules/electron/install.js`
if npm did not download it.
Vite for the web UI lives in `.tools/node_modules` (`cd .tools; npm install vite@5 @vitejs/plugin-react@4`
if it's missing).

---

## 3. Moving the repo out of OneDrive (one time, user)

OneDrive sync locks files during installs and builds. Close VS Code and all servers, then:

```powershell
New-Item -ItemType Directory -Force C:\dev
robocopy "$env:USERPROFILE\OneDrive\Documents\munder-difflin-main\munder-difflin-main" C:\dev\munder-difflin /E /MOVE /R:1 /W:1
cd C:\dev\munder-difflin
git status                                   # should be clean
npm run typecheck:server; npm run test:server # should pass from the new location
```

Move `node_modules` and `.tools` too (don't exclude them) ? reinstalling reruns the selective native
setup. If robocopy reports locked files, pause OneDrive sync and run it again.

---

## 4. Gates — every step must pass all of these

```powershell
npm run typecheck            # 1. Electron (node + web) type check
npm run typecheck:server     # 2. Server type check
npm run test:baseline        # 3. Unit tests: no NEW failures vs test/baseline-failures.txt
npm run test:server          # 4. Server tests (temp data dir, random port)
npm run build                # 5. Electron production build compiles
```

Plus `npm run build:web` from step 5 onward.

Server-test options (PowerShell: `$env:NAME='value'` before the command):
- `MD_TEST_FILTER=hive` — run only `test/server-*hive*.test.mjs`.
- `MD_SHOW_SERVER_LOG=1` — print the server's log even when tests pass (it's always printed on failure).

| Gate | Pass looks like |
|---|---|
| typecheck / typecheck:server | exit code 0, no `error TS` lines |
| test:baseline | `OK: no new failures.` (it also lists tests that started passing) |
| test:server | `ℹ fail 0` |
| build | `✓ built in …` three times, exit code 0 |

About the unit tests: `npm run test:focused` always shows ~97 failures. They are upstream problems
(stale tests) and Windows symlink permissions — proven identical with and without the web-port
changes. `test:baseline` ignores exactly those. If your change makes one of them pass, the script says
so; run `npm run test:baseline:update` and note it in the progress log. **Never** run `--update` to
hide a new failure.

---

## 5. Running the web app by hand

```powershell
Get-NetTCPConnection -LocalPort 3001,3000 -State Listen   # stop old servers first if listed
$env:MD_DATA_DIR = "$env:TEMP\md-manual-test"             # throwaway data
npm run dev:web
```

The server prints a URL like `http://localhost:3000/?token=…`. Open it in the browser. The token is
stored for the tab and removed from the address bar.

**Never** run `npm run dev` (Electron) against the default profile. The selective postinstall prepares Electron's SQLite binding without changing the server's Node path.
Use a separate profile for Electron checks, as specified by the relevant step.

---

## 6. Git habits

- Start each step on a branch: `git switch -c web/step-<n>`.
- Commit after each sub-step: `web: step <n.m> <summary>`.
- Never commit `.env`, `.api-token`, `.secret-key`, or anything from a data dir.
- To abandon a step: `git switch main; git branch -D web/step-<n>`.
