# Step 7 — Production packaging and docs

**Goal:** on a fresh clone, a few commands produce a web version that serves the UI and the API on
**one port**, with no dev servers, and the desktop app still builds. Native modules work for both.

**Prerequisite:** steps 4–6 done.

**Files to give an LLM:** `00-project-brief.md`, `WEB_PORT_PROGRESS.md`, this file,
`01-setup-and-gates.md`. Source: `package.json`, `vite.web.config.ts`, `tsconfig.server.json`,
`src/server/index.ts`, `src/server/httpApi.ts`, `src/server/security.ts`, `src/server/serverPaths.ts`,
`src/main/db.ts`, `src/main/pty.ts` (how `node-pty` is loaded), `tools/run-server-tests.cjs`,
`README.md`.

**Branch:** `git switch -c web/step-7`

---

## 7.1 Native modules — one checkout, two runtimes (do first)

Problem: `node-pty` (and `better-sqlite3`) must be compiled for **Node** (web server) and for
**Electron** (desktop) — different ABIs — but there's one `node_modules`. Today the normal install
breaks the web server.

1. Measure: which ABI is each binary built for now (`node -e "require('node-pty')"`; check
   `node_modules/node-pty/build/Release`).
2. Choose and implement **one** approach; record it as a decision:
   - **A (recommended): side-by-side binaries.** A script `tools/build-native.cjs` builds each native
     module twice and stores them as `build/Release-node/` and `build/Release-electron/`. A tiny
     loader picks the folder by `process.versions.electron`. `postinstall` calls the script instead of
     plain `electron-rebuild -f`.
   - **B: separate server install.** `server/package.json` with its own `node_modules` built for Node;
     the server bundle resolves native modules from there.
3. After this, a plain `npm install` must leave **both** the web server and the Electron app working.
   Update `01-setup-and-gates.md` §2 and the brief (remove the "never run npm install" rule only when
   this is proven).
4. Verify Electron launch **with a separate profile** (e.g. `--user-data-dir` to a temp folder) — not
   the user's real office.

## 7.2 Server build

- Bundle `src/server/index.ts` with esbuild (`platform: 'node'`, `format: 'cjs'`, `target: 'node22'`),
  externals: `node-pty`, `better-sqlite3`, `libsodium-wrappers`, `ws` → `out/server/index.cjs`.
- `REPO_ROOT` / `APP_VERSION` in `serverPaths.ts` use `__dirname`; make them correct from
  `out/server/` (inject version with esbuild `define`; resolve resources relative to the bundle).
- Script: `"build:server": "node tools/build-server.cjs"`.

## 7.3 Serve the UI from the server

- `npm run build:web` → `dist/web`.
- In `httpApi.ts`, after API routes: serve `dist/web` files (correct MIME types, cache headers for
  hashed assets, `index.html` fallback for non-`/api` GETs). Block path traversal (`/../`, encoded
  variants) — test it.
- On `GET /` (and the SPA fallback): set cookie `md_token=<token>; HttpOnly; SameSite=Strict; Path=/`.
  The client already accepts cookie auth (check `extractHttpToken` and the WS upgrade).
- Production allowed origin = the server's own origin only (no `:3000`); no CORS headers.

## 7.4 Start script

- `"start:web": "node out/server/index.cjs"` — prints `http://127.0.0.1:<port>/` and, with `MD_OPEN=1`,
  opens the default browser.
- Port from `MD_API_PORT` (default 3001). Clear error if the port is taken.
- Still refuses non-loopback binds (decision D4).

## 7.5 Docs

- `README.md`: a "Run in the browser" section — requirements, `npm install`, `npm run build:web`,
  `npm run build:server`, `npm run start:web`; the security model (this computer only, token, how to
  rotate with `MD_ROTATE_TOKEN=1`); data folder location (`~/.munder-difflin`, `MD_DATA_DIR`).
- Update `BUILD.md` §6 checklist, `01-setup-and-gates.md`, the brief's "Key facts".

## 7.6 Tests

- `test/server-static.test.mjs`: `/` returns HTML and sets the cookie; `/assets/<hashed>.js` served;
  traversal attempts 404; unknown `/api/x` → 404 JSON (not `index.html`).
- Fresh-clone rehearsal: clone into a temp folder, follow the README exactly, record every step's
  result in the handoff note.

---

## Done when

- [ ] Fresh clone → `npm install` → `npm run build:web` → `npm run build:server` → `npm run start:web`
      → app works in the browser end to end.
- [ ] `npm run build` and an Electron launch with a temp profile both work from the same checkout.
- [ ] All gates pass; QA checklist §15 (desktop regression), §16 (packaging), §17 (cross-browser) pass.
- [ ] `WEB_PORT_PROGRESS.md`: every step "Done (verified)".
