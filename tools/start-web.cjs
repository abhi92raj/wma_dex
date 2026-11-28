#!/usr/bin/env node
/**
 * npm run start:web — run Munder Difflin in the browser from one local server (UI + API, one port).
 *
 *   npm run build:web            # once, and after pulling new code
 *   npm run start:web            # serves http://127.0.0.1:3001/ (MD_API_PORT to change)
 *   MD_OPEN=1 npm run start:web  # also opens your default browser
 *
 * Local only (decision D4): it binds 127.0.0.1 and refuses other hosts unless MD_ALLOW_REMOTE=1.
 * The page sets the session token as an HttpOnly cookie; rotate it with MD_ROTATE_TOKEN=1.
 * Data folder: ~/.munder-difflin (MD_DATA_DIR to change) — separate from the desktop app (D5).
 */
'use strict';
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = join(__dirname, '..');
const dist = process.env.MD_WEB_DIST || join(ROOT, 'dist', 'web');
if (!existsSync(join(dist, 'index.html'))) {
  console.error(`[start:web] ${dist} has no index.html. Run "npm run build:web" first.`);
  process.exit(1);
}
const tsx = join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
if (!existsSync(tsx)) {
  console.error('[start:web] tsx is missing. Install dependencies first (see docs/build/01-setup-and-gates.md).');
  process.exit(1);
}
const port = process.env.MD_API_PORT || '3001';
const env = { ...process.env, NODE_ENV: 'production', MD_API_PORT: port };
const server = spawn(process.execPath, [tsx, join(ROOT, 'src', 'server', 'index.ts')], { env, stdio: 'inherit' });

if (process.env.MD_OPEN === '1') {
  const url = `http://127.0.0.1:${port}/`;
  const tryOpen = async () => {
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(`${url}api/health`)).ok) break; } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 500));
    }
    // No shell: the URL is a fixed loopback address.
    const [cmd, args] = process.platform === 'win32' ? ['explorer.exe', [url]]
      : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
    try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { /* print only */ }
  };
  void tryOpen();
}

const forward = (sig) => () => { try { server.kill(sig); } catch { /* gone */ } };
process.on('SIGINT', forward('SIGINT'));
process.on('SIGTERM', forward('SIGTERM'));
server.on('exit', (code) => process.exit(code ?? 0));
