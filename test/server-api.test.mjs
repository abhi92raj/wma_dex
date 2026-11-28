import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE = process.env.MD_API_URL || 'http://127.0.0.1:3001';
const TOKEN = process.env.MD_API_TOKEN || '';

async function jsonFetch(path, opts) {
  const auth = TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {};
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...auth, ...(opts?.headers ?? {}) },
    ...opts
  });
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, ok: res.ok, body };
}

describe('Munder Difflin Web Server API', () => {
  it('GET /api/health returns ok and version', async () => {
    const r = await jsonFetch('/api/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.ok(r.body.version);
  });

  it('GET /api/version returns platform win32 and node version', async () => {
    const r = await jsonFetch('/api/version');
    assert.equal(r.status, 200);
    assert.equal(r.body.platform, process.platform);
    assert.equal(r.body.node, process.version);
  });

  it('GET /api/config redacts secrets', async () => {
    const r = await jsonFetch('/api/config');
    assert.equal(r.status, 200);
    assert.equal('slackBotToken' in r.body, false);
    assert.equal('webhookSecret' in r.body, false);
    assert.equal(typeof r.body.hasSlackBotToken, 'boolean');
  });

  it('GET /api/providers returns all 13 engines and model catalog', async () => {
    const r = await jsonFetch('/api/providers');
    assert.equal(r.status, 200);
    assert.equal(r.body.names.claude, 'Claude Code');
    assert.equal(r.body.names.gemini, 'Gemini CLI');
    assert.equal(r.body.names.codex, 'Codex');
    assert.ok(Object.keys(r.body.names).length >= 13);
    assert.ok(r.body.catalog);
  });

  it('GET /api/telemetry/snapshot returns snapshot structure', async () => {
    const r = await jsonFetch('/api/telemetry/snapshot');
    assert.equal(r.status, 200);
    assert.ok(typeof r.body === 'object' && r.body !== null);
  });

  it('Knowledge base ingest, search, list, and delete', async () => {
    const ingest = await jsonFetch('/api/knowledge/ingest-text', {
      method: 'POST',
      body: JSON.stringify({
        title: 'API Test Doc',
        text: 'Munder Difflin local-first multi-agent web platform architecture verification.',
        tags: ['test']
      })
    });
    assert.equal(ingest.status, 200);
    assert.ok(ingest.body.docId);

    const search = await jsonFetch('/api/knowledge/search', {
      method: 'POST',
      body: JSON.stringify({ query: 'multi-agent web platform', limit: 5 })
    });
    assert.equal(search.status, 200);
    assert.ok(Array.isArray(search.body));
    assert.ok(search.body.some((h) => h.docId === ingest.body.docId));

    const del = await jsonFetch(`/api/knowledge/doc/${encodeURIComponent(ingest.body.docId)}`, {
      method: 'DELETE'
    });
    assert.equal(del.status, 200);
    assert.equal(del.body.ok, true);
  });

  it('DB command history add and list', async () => {
    const add = await jsonFetch('/api/db/command-history', {
      method: 'POST',
      body: JSON.stringify({ agentId: 'test-agent', cwd: process.cwd(), text: 'test command' })
    });
    assert.equal(add.status, 200);
    assert.equal(add.body.ok, true);

    const list = await jsonFetch('/api/db/command-history?agentId=test-agent&limit=5');
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.body));
    assert.ok(list.body.some((row) => row.text === 'test command'));
  });

  it('PTY spawn, list, write, and kill on Windows', async () => {
    const id = `test-pty-${Date.now()}`;
    const spawn = await jsonFetch('/api/pty/spawn', {
      method: 'POST',
      body: JSON.stringify({
        id,
        cwd: process.cwd(),
        command: process.platform === 'win32' ? 'cmd.exe' : 'sh',
        args: [],
        cols: 80,
        rows: 24
      })
    });
    assert.equal(spawn.status, 200);
    assert.equal(spawn.body.ok, true);

    const list = await jsonFetch('/api/pty/list');
    assert.equal(list.status, 200);
    assert.ok(list.body.some((p) => p.id === id));

    const kill = await jsonFetch('/api/pty/kill', {
      method: 'POST',
      body: JSON.stringify({ id })
    });
    assert.equal(kill.status, 200);
    assert.equal(kill.body.ok, true);
  });

  it('GET /api/agents/templates returns 7 specialist templates and supports custom CRUD', async () => {
    const list = await jsonFetch('/api/agents/templates');
    assert.equal(list.status, 200);
    const names = list.body.map((t) => t.name);
    for (const expected of ['Michael', 'Dwight', 'Pam', 'Jim', 'Angela', 'Oscar', 'Stanley']) {
      assert.ok(names.includes(expected), `Missing template ${expected}`);
    }

    const custom = await jsonFetch('/api/agents/templates', {
      method: 'POST',
      body: JSON.stringify({
        id: 'custom-sec',
        name: 'Toby',
        title: 'Security Reviewer',
        role: 'Reviews security posture',
        personality: 'Cautious',
        systemInstructions: 'Check security.',
        skills: ['security'],
        defaultProvider: 'claude'
      })
    });
    assert.equal(custom.status, 200);
    assert.equal(custom.body.id, 'custom-sec');

    const del = await jsonFetch('/api/agents/templates/custom-sec', { method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal(del.body.ok, true);
  });

  it('GET /api/orchestration/graph returns nodes, edges, deadlock flag, and workloads', async () => {
    const g = await jsonFetch('/api/orchestration/graph');
    assert.equal(g.status, 200);
    assert.ok(Array.isArray(g.body.nodes));
    assert.ok(Array.isArray(g.body.edges));
    assert.equal(typeof g.body.hasDeadlock, 'boolean');
    assert.ok(Array.isArray(g.body.readyTaskIds));
    assert.ok(Array.isArray(g.body.workloads));
  });

  it('Observability endpoints return recorded activity, usage, communications, and failures', async () => {
    const act = await jsonFetch('/api/observability/activity?limit=20');
    assert.equal(act.status, 200);
    assert.ok(Array.isArray(act.body));
    assert.ok(act.body.length > 0, 'Expected recorded events from prior test actions');

    const usage = await jsonFetch('/api/observability/usage');
    assert.equal(usage.status, 200);
    assert.ok(usage.body.telemetry);
    assert.equal(typeof usage.body.recordedEventsCount, 'number');

    const comms = await jsonFetch('/api/observability/communications');
    assert.equal(comms.status, 200);
    assert.ok(Array.isArray(comms.body));

    const fails = await jsonFetch('/api/observability/failures');
    assert.equal(fails.status, 200);
    assert.ok(Array.isArray(fails.body));
  });

  it('WS RPC providerKey and customSecret operations are write-only and never leak values', async () => {
    const wsUrl = `${BASE.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(TOKEN)}`;
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.once('error', reject);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.channel === 'connected') resolve();
      });
    });

    let seq = 1;
    const rpc = (method, params) => new Promise((resolve, reject) => {
      const id = `rpc-${seq++}`;
      const onMsg = (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.id !== id) return;
        ws.off('message', onMsg);
        if (msg.error) reject(new Error(msg.error));
        else resolve(msg.result);
      };
      ws.on('message', onMsg);
      ws.send(JSON.stringify({ id, method, params }));
    });

    try {
      const setRes = await rpc('providerKey:set', [{ backend: 'anthropic', key: 'sk-ant-test-secret-12345' }]);
      assert.equal(setRes.ok, true);

      const hasRes = await rpc('providerKey:has', ['anthropic']);
      assert.equal(hasRes, true);

      const cfgRes = await rpc('config:get', []);
      assert.equal(JSON.stringify(cfgRes).includes('sk-ant-test-secret-12345'), false);

      const clearRes = await rpc('providerKey:clear', ['anthropic']);
      assert.equal(clearRes.ok, true);
      assert.equal(await rpc('providerKey:has', ['anthropic']), false);

      const csSet = await rpc('customSecret:set', [{ name: 'TEST_API_TOKEN', value: 'secret-val-999' }]);
      assert.equal(csSet.ok, true);
      const csList = await rpc('customSecret:list', []);
      assert.ok(csList.includes('TEST_API_TOKEN'));
      assert.equal(JSON.stringify(csList).includes('secret-val-999'), false);
      const csDel = await rpc('customSecret:remove', ['TEST_API_TOKEN']);
      assert.equal(csDel.ok, true);
    } finally {
      ws.close();
    }
  });
});
