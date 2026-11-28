# Step 5 — Browser replacements for desktop-only features

**Goal:** features that rely on Electron (native dialogs, file paths from drag-and-drop, window
controls, updater…) either work in the browser in a sensible way, or are cleanly hidden.

**Prerequisite:** step 4 done; the coverage test's `ELECTRON_ONLY` list is the to-do list for this step.

**Files to give an LLM:** `00-project-brief.md`, `WEB_PORT_PROGRESS.md`, this file,
`01-setup-and-gates.md`. Source: `src/preload/cthApi.ts`, `src/renderer/src/api/client.ts`,
`test/ipc-coverage.test.cjs`, and renderer components that call each method (find with
`Select-String -Path src\renderer\src -Recurse -Pattern "cth\.<method>"`).

**Branch:** `git switch -c web/step-5`

---

## 5.1 Platform flag

- Add `platformKind: 'electron' | 'web'` to the API (`'electron'` in `src/preload/index.ts`, `'web'`
  in `client.ts`).
- Add a small helper `isWeb()` in the renderer. Use it for every UI guard below.

## 5.2 Replacements

| Desktop API | Browser behaviour | Where |
|---|---|---|
| `chooseFolder`, `dialog:*` | New `components/FolderPicker.tsx` modal: starts at the user's home, lists folders through the existing fs list handler, breadcrumbs, "paste a path" field, Select/Cancel. Returns the same shape the desktop dialog returns. | renderer + override |
| `openExternal` | `window.open(url, '_blank', 'noopener,noreferrer')`. Allow only `http:`, `https:`, `mailto:`; refuse others with a toast. | override |
| `revealPath`, `openTerminalAt`, `skillsReveal`, `revealDamagedFile` | Server runs `explorer.exe /select,<path>` (Windows), `open -R` (macOS), `xdg-open <dir>` (Linux). Works because the server is on the same computer. Validate the path exists and is inside allowed roots. | server handler |
| `pathForFile`, `attachFiles`, `saveClipboardImage`, `importHireFiles`, `kgAddFiles` | New `POST /api/upload` (token required, JSON `{ name, base64 }` or multipart, size cap e.g. 25 MB, filename sanitised) → saves to `<dataDir>/uploads/<uuid>/<name>` → returns the absolute path. Client uploads first, then calls the normal method with that path. Clean uploads older than 7 days at start-up. | server + override |
| `readClipboardSync` | Can't be sync in a browser: return the last value cached by async `readClipboard`; update callers to prefer async where easy. | override |
| `windowChrome`, `confirmClose`, `cancelClose`, `onCloseRequested`, `setLoginItem`, `sleepScreen`, `graphicsRestart`, `setGraphicsMode`, `update*`, `appMenu:*` | Return `{ ok: false, reason: 'web' }`; hide the buttons/menus in web mode. | override + UI guards |
| `setNotifications`, notify events | Browser `Notification` API; ask permission on first enable; fall back to an in-app toast. | override |
| `onPowerResume` | Fire on `visibilitychange` → visible after > 60 s hidden, and on WS reconnect. | override |
| `realtime*` (voice) | Hide in web mode (deferred). | UI guard |

## 5.3 UI guards

For each hidden item, find its button/menu in `src/renderer/src` and wrap it with `!isWeb()`.
Don't change Electron behaviour. Don't delete anything.

## 5.4 Tests

- `test/server-upload.test.mjs`: upload works with token; 401 without; oversize rejected; `../` in the
  name can't escape the uploads folder.
- `test/server-reveal.test.mjs`: path outside allowed roots refused (don't actually open Explorer in
  tests — inject the opener so the test can check the call).
- Coverage test: `ELECTRON_ONLY` now contains only the hidden items, each with a one-line reason.

## 5.5 Manual check (browser)

Folder picker in onboarding; drag a file onto an agent; paste an image; open an external link; reveal
a file; notifications on; window controls hidden. Console clean on Settings, Add agent, Command
Center, file editor, git panel.

---

## Done when

- [ ] All gates pass (plus `npm run build:web`).
- [ ] Tests above pass.
- [ ] QA checklist §14 passes; results recorded.
- [ ] `WEB_PORT_PROGRESS.md` updated.

## Traps

- Upload = a new way for a web page to write files. Keep it behind the token, JSON/multipart only,
  size cap, fixed destination folder, sanitised names. Never let the client choose the destination.
- `openExternal` with `javascript:` or `file:` URLs must be refused.
