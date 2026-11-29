# Step 7 — Production packaging and docs

**Goal:** on a fresh clone, a few commands produce a web version that serves the UI and the API on
**one port**, with no dev servers, and the desktop app still builds. Native modules work for both.

**Prerequisite:** steps 4–6 done.

**Files to give an LLM:** `00-project-brief.md`, `progress.md`, this file,
`01-setup-and-gates.md`. Source: `package.json`, `vite.web.config.ts`, `tsconfig.server.json`,
`src/server/index.ts`, `src/server/httpApi.ts`, `src/server/security.ts`, `src/server/serverPaths.ts`,
`src/main/db.ts`, `src/main/pty.ts` (how `node-pty` is loaded), `tools/run-server-tests.cjs`,
`README.md`.

**Branch:** `git switch -c web/step-7`

---

## 7.1 Native modules ? one checkout, two runtimes (done; measured selective setup)

The modules do not need parallel copies. Measurements on Windows x64: Node 24.19.0 has module ABI
137; Electron 32.3.3 embeds Node 20.18.1 (ABI 128, N-API 9). `node-pty` 1.1.0 ships a Node-API
prebuild, and a shell-spawn smoke check succeeds under both Node and Electron. `better-sqlite3`
11.10.0 has a raw-ABI binding: its existing binary does not load under plain Node, while the web
server already uses Node 24's built-in `node:sqlite` fallback.

Implementation: `postinstall` runs `electron-rebuild -f -w better-sqlite3` only. `node-pty` stays on
its shared Node-API prebuild. `electron-builder.yml` sets `npmRebuild: false` so packaging does not
rewrite the shared PTY binary or rebuild already prepared modules. This is the selective equivalent
of option A; no custom dual-directory loader or second server install is needed.

Verified locally: Electron's embedded Node opened an in-memory `better-sqlite3` DB and queried it;
`node-pty` spawned `cmd.exe` under both runtimes; the server's Node runtime still uses its built-in
SQLite path. A full Electron GUI launch with a throwaway profile remains under B-ENV-4 and is a
separate gate.

---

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
- [ ] `progress.md`: every step "Done (verified)".
