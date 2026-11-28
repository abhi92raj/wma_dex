// Step 7: production server serves the built app on the same port as the API.
// Boots its own server with NODE_ENV=production (needs dist/web — npm run build:web).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DIST = path.join(ROOT, 'dist', 'web');
const built = fs.existsSync(path.join(DIST, 'index.html'));
let server; let port; let dataDir; let base;

const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

describe('Production server serves the web app (one port)', { skip: built ? false : 'dist/web not built (npm run build:web)' }, () => {
  before(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-static-'));
    port = await freePort();
    base = `http://127.0.0.1:${port}`;
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'src/server/index.ts')], {
      env: { ...process.env, NODE_ENV: 'production', MD_DATA_DIR: dataDir, MD_API_PORT: String(port), MD_API_HOST: '127.0.0.1' }, stdio: 'ignore'
    });
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* not up */ }
      await new Promise((r) => setTimeout(r, 250));
    }
  });
  after(() => {
    if (server?.pid) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      else server.kill('SIGKILL');
    }
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* best-effort */ }
  });

  it('GET / serves the app and sets the token as an HttpOnly, SameSite=Strict cookie', async () => {
    const r = await fetch(`${base}/`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    const cookie = r.headers.get('set-cookie') ?? '';
    assert.match(cookie, /^md_token=[0-9a-f]{32,}/);
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.match(await r.text(), /<div id="root">|id="root"/);
  });

  it('serves hashed assets with long caching, and 404s a missing asset (no HTML fallback)', async () => {
    const assets = fs.readdirSync(path.join(DIST, 'assets')).filter((f) => f.endsWith('.js'));
    const a = await fetch(`${base}/assets/${assets[0]}`);
    assert.equal(a.status, 200);
    assert.match(a.headers.get('cache-control') ?? '', /immutable/);
    assert.equal((await fetch(`${base}/assets/does-not-exist.js`)).status, 404);
  });

  it('app routes fall back to index.html', async () => {
    const r = await fetch(`${base}/some/app/route`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
  });

  it('path traversal never leaves dist/web', async () => {
    for (const p of ['/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/assets/..%2f..%2f..%2fpackage.json']) {
      const r = await fetch(`${base}${p}`);
      const body = await r.text();
      assert.equal(body.includes('"munder-difflin"'), false, `${p} leaked package.json`);
    }
  });

  it('the API still needs the token: none → 401, cookie → 200; unknown /api path is JSON 404', async () => {
    assert.equal((await fetch(`${base}/api/config`)).status, 401);
    const cookie = ((await fetch(`${base}/`)).headers.get('set-cookie') ?? '').split(';')[0];
    const ok = await fetch(`${base}/api/config`, { headers: { cookie } });
    assert.equal(ok.status, 200);
    const nf = await fetch(`${base}/api/nope`, { headers: { cookie } });
    assert.equal(nf.status, 404);
    assert.match(nf.headers.get('content-type') ?? '', /json/);
  });

  it('a foreign Origin is refused in production (the Vite dev origin too)', async () => {
    assert.equal((await fetch(`${base}/`, { headers: { Origin: 'https://evil.example' } })).status, 403);
    assert.equal((await fetch(`${base}/api/health`, { headers: { Origin: 'http://localhost:3000' } })).status, 403);
  });
});
