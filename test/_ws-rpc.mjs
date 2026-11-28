// Shared helper for server tests: a WebSocket client that talks to the server exactly like the
// browser bridge (src/renderer/src/api/client.ts): RPC { id, method: channel, params: [args] },
// events { channel, payload: [args] } (payload is ALWAYS the listener's argument array).
import assert from 'node:assert/strict';
import WebSocket from 'ws';

export const BASE = process.env.MD_API_URL || 'http://127.0.0.1:3001';
export const TOKEN = process.env.MD_API_TOKEN || '';

export async function connect() {
  const ws = new WebSocket(`${BASE.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(TOKEN)}`, { headers: { Origin: BASE } });
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  const problems = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw));
    if (process.env.MD_TEST_DEBUG) console.log('[ws<-]', JSON.stringify(msg).slice(0, 140));
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.result);
      return;
    }
    if (msg.channel) {
      if (!Array.isArray(msg.payload)) { problems.push(`event ${msg.channel} payload is not an argument array`); return; }
      for (const fn of listeners.get(msg.channel) ?? []) fn(msg.payload);
    }
  });
  const client = {
    rpc(method, ...params) {
      const id = `t-${nextId++}`;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`RPC timeout ${method}`)); }, 30_000);
        pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
        // Same encoding as the browser bridge (src/core/rpcWire.ts): undefined args survive.
        ws.send(JSON.stringify({ id, method, params: params.map((a) => (a === undefined ? { $md: 'undefined' }
          : a instanceof Uint8Array ? { $md: 'bytes', b64: Buffer.from(a).toString('base64') } : a)) }));
      });
    },
    on(channel, fn) {
      if (!listeners.has(channel)) listeners.set(channel, new Set());
      listeners.get(channel).add(fn);
      return () => listeners.get(channel)?.delete(fn);
    },
    waitFor(channel, pred = () => true, ms = 10_000) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { off(); reject(new Error(`no ${channel} within ${ms}ms`)); }, ms);
        const off = client.on(channel, (args) => { if (pred(args)) { clearTimeout(timer); off(); resolve(args); } });
      });
    },
    /** Fails the test if any event broke the wire rule. */
    assertWireRule() { assert.deepEqual(problems, []); },
    close() { try { ws.close(); } catch { /* noop */ } }
  };
  return client;
}

export async function rest(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}`, ...(opts.headers ?? {}) }
  });
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body };
}
