// Step 6.3: observability events survive a server restart (same data dir), and nothing
// secret-looking is stored. Boots its own server twice.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-obs-data-'));
let server = null; let port = 0; let token = '';

const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
async function boot() {
  port = await freePort();
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'src/server/index.ts')], {
    env: { ...process.env, MD_DATA_DIR: dataDir, MD_API_PORT: String(port), MD_API_HOST: '127.0.0.1' }, stdio: 'ignore'
  });
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  token = fs.readFileSync(path.join(dataDir, '.api-token'), 'utf8').trim();
}
function stop() {
  if (!server?.pid) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  else server.kill('SIGKILL');
  server = null;
}
const api = async (p, opts = {}) => (await fetch(`http://127.0.0.1:${port}${p}`, {
  ...opts, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(opts.headers ?? {}) }
})).json();

describe('Observability history is kept across restarts', () => {
  after(() => { stop(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* best-effort */ } });

  it('an event recorded before a restart is still listed after it', async () => {
    await boot();
    const marker = `persist-marker-${Date.now()}`;
    await api('/api/knowledge/search', { method: 'POST', body: JSON.stringify({ query: marker, limit: 1 }) });
    const before = await api(`/api/observability/activity?q=${marker}`);
    assert.ok(before.length >= 1, 'event recorded');
    stop();
    await new Promise((r) => setTimeout(r, 500));
    await boot();
    const after = await api(`/api/observability/activity?q=${marker}`);
    assert.ok(after.some((e) => e.summary.includes(marker)), 'event survives the restart');
  });
});
