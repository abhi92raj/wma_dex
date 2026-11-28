// The real agent spawn path over WebSocket RPC, exactly as the browser calls it
// (window.cth → CthTransport → WS { id, method: channel, params: [args] }).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import WebSocket from 'ws';

const BASE = process.env.MD_API_URL || 'http://127.0.0.1:3001';
const TOKEN = process.env.MD_API_TOKEN || '';
const WS_URL = `${BASE.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(TOKEN)}`;

let ws;
let nextId = 1;
const pending = new Map();
const listeners = new Map(); // channel -> Set<(args[]) => void>

function rpc(method, ...params) {
  const id = `t-${nextId++}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`RPC timeout ${method}`)); }, 30_000);
    pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
function on(channel, fn) {
  if (!listeners.has(channel)) listeners.set(channel, new Set());
  listeners.get(channel).add(fn);
  return () => listeners.get(channel)?.delete(fn);
}
function waitFor(channel, pred, ms = 10_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error(`no ${channel} within ${ms}ms`)); }, ms);
    const off = on(channel, (args) => { if (pred(args)) { clearTimeout(timer); off(); resolve(args); } });
  });
}

describe('Agent spawn path over WS RPC (step 4.4.1 server wiring)', () => {
  before(async () => {
    ws = new WebSocket(WS_URL, { headers: { Origin: BASE } });
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (process.env.MD_TEST_DEBUG) console.log('[ws<-]', JSON.stringify(msg).slice(0, 140));
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result);
        return;
      }
      if (msg.channel) {
        // Wire rule: payload is ALWAYS the listener's argument array.
        assert.ok(Array.isArray(msg.payload), `event ${msg.channel} payload must be an argument array`);
        for (const fn of listeners.get(msg.channel) ?? []) fn(msg.payload);
      }
    });
  });
  after(() => { try { ws.close(); } catch { /* noop */ } });

  it('spawns a command through the real spawn path and streams its output', async () => {
    const id = `spawn-path-${Date.now()}`;
    const isWin = process.platform === 'win32';
    const gotOutput = waitFor(`pty:data:${id}`, (args) => typeof args[0] === 'string' && args[0].includes('spawn-path-ok'));
    // Subscribe before spawning: the command can end on its own before we would ask.
    const exited = waitFor(`pty:exit:${id}`, () => true, 20_000);
    const res = await rpc('pty:spawn', {
      id,
      cwd: os.tmpdir(),
      command: isWin ? 'cmd.exe' : 'sh',
      args: isWin ? ['/c', 'echo spawn-path-ok & ping -n 3 127.0.0.1 >NUL'] : ['-c', 'echo spawn-path-ok; sleep 2'],
      cols: 80,
      rows: 24
    });
    assert.equal(res.ok, true, `spawn failed: ${res.error ?? ''}`);
    await gotOutput;

    const list = await rpc('pty:list');
    assert.ok(Array.isArray(list) && list.some((p) => p.id === id), 'spawned pty should be listed');

    // The command ends on its own (~2 s): a natural exit sends pty:exit:<id>.
    await exited;
    const after = await rpc('pty:list');
    assert.ok(!after.some((p) => p.id === id), 'an exited pty is no longer listed');
  });

  it('pty:kill ends a running terminal (no exit event: the caller asked for it, same as desktop)', async () => {
    const id = `spawn-kill-${Date.now()}`;
    const isWin = process.platform === 'win32';
    const res = await rpc('pty:spawn', {
      id, cwd: os.tmpdir(), command: isWin ? 'cmd.exe' : 'sh',
      args: isWin ? ['/c', 'ping -n 30 127.0.0.1 >NUL'] : ['-c', 'sleep 30'], cols: 80, rows: 24
    });
    assert.equal(res.ok, true);
    const killed = await rpc('pty:kill', id);
    assert.equal(killed.ok, true);
    const after = await rpc('pty:list');
    assert.ok(!after.some((p) => p.id === id), 'a killed pty is no longer listed');
  });

  // A KNOWN engine whose CLI is not installed gets the missing-CLI card (same as the desktop app).
  // An arbitrary unknown command is a "custom" engine and runs through the shell — upstream behaviour.
  // Safe: without installNow the spawn path only draws the card; no installer runs until a person presses Install.
  // (noAutoInstall would skip the check entirely — it is for the post-install relaunch.)
  it('a known engine whose CLI is missing returns the install card, without installing', async (t) => {
    const missing = ['crush', 'opencode', 'kimi', 'grok'];
    const { execFileSync } = await import('node:child_process');
    const isInstalled = (c) => { try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [c], { stdio: 'ignore' }); return true; } catch { return false; } };
    const pick = missing.find((c) => !isInstalled(c));
    if (!pick) { t.skip('every candidate engine is installed here'); return; }
    const id = `spawn-missing-${Date.now()}`;
    const cardEvent = waitFor(`pty:cli-missing:${id}`, () => true, 15_000).catch(() => null);
    const res = await rpc('pty:spawn', {
      id, cwd: os.tmpdir(), command: pick, provider: pick, args: [], cols: 80, rows: 24
    });
    assert.equal(typeof res, 'object');
    assert.equal(res.ok, true, 'the agent exists; its terminal shows what is missing');
    const card = res.cliMissing ?? (await cardEvent)?.[0];
    assert.ok(card, `expected a missing-CLI card for ${pick}, got ${JSON.stringify(res)}`);
    assert.deepEqual(await rpc('pty:cliMissingState', id), card, 'the browser can recover the missing-CLI card after reconnect');
    assert.equal(await rpc('pty:cliSetupState', id), null, 'no sign-in setup is active before Install');
    assert.ok(Array.isArray(await rpc('codex:waitingFolders')), 'Codex Settings approvals answer through RPC');
    assert.ok(Array.isArray(await rpc('codex:allowedFolders')), 'allowed Codex folders answer through RPC');
    const listed = await rpc('pty:list');
    assert.ok(!listed.some((p) => p.id === id), 'no process is started for a missing CLI');
    try { await rpc('pty:kill', id); } catch { /* may not exist */ }
  });

  it('invalid spawn options are refused', async () => {
    const res = await rpc('pty:spawn', { id: 42 });
    assert.equal(res.ok, false);
  });

  it('an unknown channel fails loudly (no silent undefined)', async () => {
    await assert.rejects(() => rpc('definitely:notAChannel'), /Unknown method/);
  });
});
