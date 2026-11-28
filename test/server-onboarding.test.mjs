// The browser onboarding sequence, server side, on a FRESH server (no home yet):
// OnboardingWizard → cth.ensureHarnessHome(home) → cth.updateConfig({ onboardingComplete, harnessHome, … }).
// The desktop app starts the office on that unset → set transition (configUpdate.ts); so must the server.
// No agent is spawned: the renderer starts Michael, not the server.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import WebSocket from 'ws';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
let server; let port; let dataDir; let token; let ws; let home; let home2;
let nextId = 1; const pending = new Map();

const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });
const rpc = (method, ...params) => new Promise((resolve, reject) => {
  const id = `o-${nextId++}`;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`RPC timeout ${method}`)); }, 30_000);
  pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
  ws.send(JSON.stringify({ id, method, params: params.map((a) => (a === undefined ? { $md: 'undefined' } : a)) }));
});
const rest = async (p) => (await fetch(`http://127.0.0.1:${port}${p}`, { headers: { Authorization: `Bearer ${token}` } })).json();

describe('Browser onboarding sets the first home and starts the office (fresh server)', () => {
  before(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-onb-data-'));
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-onb-home-'));
    home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'md-onb-home2-'));
    port = await freePort();
    server = spawn(process.execPath, [path.join(ROOT, 'node_modules/tsx/dist/cli.mjs'), path.join(ROOT, 'src/server/index.ts')], {
      env: { ...process.env, MD_DATA_DIR: dataDir, MD_API_PORT: String(port), MD_API_HOST: '127.0.0.1' },
      stdio: 'ignore'
    });
    for (let i = 0; i < 120; i++) {
      try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) break; } catch { /* not up */ }
      await new Promise((r) => setTimeout(r, 250));
    }
    token = fs.readFileSync(path.join(dataDir, '.api-token'), 'utf8').trim();
    ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${token}`, { headers: { Origin: `http://127.0.0.1:${port}` } });
    await new Promise((r, j) => { ws.once('open', r); ws.once('error', j); });
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error)) : p.resolve(m.result); }
    });
  });
  after(() => {
    try { ws?.close(); } catch { /* noop */ }
    if (server?.pid) {
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      else server.kill('SIGKILL');
    }
    for (const d of [dataDir, home, home2]) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* best-effort */ } }
  });

  it('starts with no office', async () => {
    const st = await rest('/api/office/status');
    assert.equal(st.running, false);
  });

  it('ensureHarnessHome + updateConfig (the wizard\'s two calls) complete onboarding and start the office', async () => {
    const ensure = await rpc('config:ensureHome', home);
    assert.equal(ensure.ok, true, JSON.stringify(ensure));
    const next = await rpc('config:update', {
      onboardingComplete: true, audience: 'technical', harnessHome: home,
      registeredRepos: [], autoMode: false, godProvider: 'claude', telemetryEnabled: false
    });
    assert.equal(next.onboardingComplete, true);
    assert.equal(path.resolve(next.harnessHome).toLowerCase(), path.resolve(home).toLowerCase());
    for (const secret of ['slackBotToken', 'webhookSecret']) assert.equal(secret in next, false, 'reply is redacted');
    let st;
    for (let i = 0; i < 40; i++) { st = await rest('/api/office/status'); if (st.running) break; await new Promise((r) => setTimeout(r, 250)); }
    assert.equal(st.running, true, `office should start after onboarding: ${JSON.stringify(st)}`);
    assert.ok(fs.existsSync(path.join(home, 'hive')), 'hive folder created');
  });

  it('normalises fields like the desktop app (responder "" is stored as absent)', async () => {
    const cfg = await rpc('config:update', { responder: '   ' });
    assert.equal(cfg.responder, undefined);
  });

  it('refuses to switch to a different home through config:update (D10)', async () => {
    await assert.rejects(() => rpc('config:update', { harnessHome: home2 }), /changeHome/);
    const st = await rest('/api/office/status');
    assert.equal(path.resolve(st.home).toLowerCase(), path.resolve(home).toLowerCase());
  });
});
