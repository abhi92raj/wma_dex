import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const BASE = process.env.MD_API_URL || 'http://127.0.0.1:3001';
const TOKEN = process.env.MD_API_TOKEN || '';

async function api(urlPath, opts) {
  const res = await fetch(`${BASE}${urlPath}`, {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${TOKEN}`,
      ...(opts?.headers ?? {})
    },
    ...opts
  });
  return { status: res.status, body: await res.json() };
}

const setHome = (home) =>
  api('/api/config/harness-home', { method: 'POST', body: JSON.stringify({ path: home }) });

const temps = [];
const tempHome = (tag) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `md-hive-${tag}-`));
  temps.push(d);
  return d;
};

// Tests run in order against ONE server: the first leaves the office stopped, the
// second starts it, the third relies on it running.
describe('Munder Difflin Office Engine & Hive Router (Step 3)', () => {
  after(() => {
    for (const d of temps) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* best-effort */ } }
  });

  it('refuses to start the office on a hive another live floor holds (floor lock)', async () => {
    const before = await api('/api/office/status');
    assert.equal(before.status, 200);
    assert.equal(before.body.running, false, 'office must not run before a home is chosen');

    const held = tempHome('held');
    const hiveRoot = path.join(held, 'hive');
    fs.mkdirSync(hiveRoot, { recursive: true });
    // A live pid (this test process) with a different data dir = another floor.
    fs.writeFileSync(
      path.join(hiveRoot, '.floor-lock'),
      JSON.stringify({ pid: process.pid, userData: path.join(os.tmpdir(), 'some-other-floor'), since: new Date().toISOString() }),
      'utf8'
    );

    const r = await setHome(held);
    assert.equal(r.status, 200);
    assert.equal(r.body.office.running, false, 'office must not start on a held hive');
    assert.match(String(r.body.office.refused), /open in another/i);

    // The other floor's lock is never touched.
    const lock = JSON.parse(fs.readFileSync(path.join(hiveRoot, '.floor-lock'), 'utf8'));
    assert.equal(lock.pid, process.pid);
  });

  it('starts the office on a free hive and routes outbox -> inbox', async () => {
    const home = tempHome('free');
    const setup = await setHome(home);
    assert.equal(setup.status, 200);
    assert.equal(setup.body.ok, true);
    assert.equal(setup.body.office.running, true, `office should start: ${setup.body.office.refused ?? ''}`);

    const hiveRoot = path.join(home, 'hive');
    const lock = JSON.parse(fs.readFileSync(path.join(hiveRoot, '.floor-lock'), 'utf8'));
    assert.ok(Number.isInteger(lock.pid), 'server should hold the floor lock');

    const agentADir = path.join(hiveRoot, 'agents', 'agent-a');
    const agentBDir = path.join(hiveRoot, 'agents', 'agent-b');
    // Same folders the hive makes for a real agent (hive.ts ensureAgent): the router
    // archives each routed file into outbox/.sent, so that folder must exist.
    fs.mkdirSync(path.join(agentADir, 'outbox', '.sent'), { recursive: true });
    fs.mkdirSync(path.join(agentBDir, 'inbox'), { recursive: true });
    fs.writeFileSync(
      path.join(hiveRoot, 'registry.json'),
      JSON.stringify({
        godId: 'agent-a',
        agents: {
          'agent-a': { id: 'agent-a', name: 'Michael', cwd: home, isGod: true, provider: 'claude' },
          'agent-b': { id: 'agent-b', name: 'Dwight', cwd: home, provider: 'claude' }
        }
      }, null, 2),
      'utf8'
    );

    const msgId = `msg-${Date.now()}`;
    const subject = `Step 3 router test ${msgId}`;
    fs.writeFileSync(
      path.join(agentADir, 'outbox', `${msgId}.json`),
      JSON.stringify({
        id: msgId,
        ts: Date.now(),
        from: 'agent-a',
        to: 'agent-b',
        act: 'request',
        subject,
        body: 'Verify outbox to inbox delivery on the web server.',
        requires_reply: true,
        hops: 0
      }),
      'utf8'
    );

    // The router gives every routed message its own harness id (#566), so match by
    // subject + sender, not by the draft's id.
    const deadline = Date.now() + 10_000;
    let copies = [];
    while (Date.now() < deadline) {
      const inboxRes = await api('/api/hive/messages/agent-b');
      copies = Array.isArray(inboxRes.body)
        ? inboxRes.body.filter((m) => m.subject === subject && m.from === 'agent-a')
        : [];
      if (copies.length) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.ok(copies.length > 0, 'Expected message to be routed from agent-a outbox to agent-b inbox within 10s');

    // Archived once, not re-sent: the draft left the outbox, and after a few more
    // router passes there is still exactly one copy.
    assert.equal(fs.existsSync(path.join(agentADir, 'outbox', `${msgId}.json`)), false, 'draft should leave the outbox');
    await new Promise((r) => setTimeout(r, 3500));
    const again = (await api('/api/hive/messages/agent-b')).body.filter((m) => m.subject === subject);
    assert.equal(again.length, 1, 'message must be delivered exactly once');

    // The hive is a git repo the app owns. Routing does NOT commit right away: commits are
    // batched by HiveCommitQueue over a 5-minute window (HIVE_COMMIT_WINDOW_MS), so we only
    // check the repo exists and has history, not a "routed" commit.
    const log = execFileSync('git', ['-C', hiveRoot, 'log', '--oneline', '-5'], { encoding: 'utf8' });
    assert.ok(log.trim().length > 0, 'hive should be a git repo with at least one commit');

    const logRes = await api('/api/hive/log?limit=50');
    assert.equal(logRes.status, 200);
    assert.ok(Array.isArray(logRes.body));
    assert.ok(logRes.body.some((e) => e.kind === 'app-start'), 'Expected app-start entry in hive log');

    const st = await api('/api/office/status');
    assert.equal(st.body.running, true);
    assert.equal(path.resolve(st.body.home).toLowerCase(), path.resolve(home).toLowerCase());
  });

  it('refuses a different hive while the office runs, and allows the same one again', async () => {
    const running = (await api('/api/office/status')).body;
    assert.equal(running.running, true);

    const other = tempHome('other');
    const r = await setHome(other);
    assert.equal(r.body.ok, false);
    assert.match(String(r.body.error), /Stop the server/);

    const p = await api('/api/config', { method: 'PATCH', body: JSON.stringify({ harnessHome: other }) });
    assert.equal(p.status, 409);

    const cfg = (await api('/api/config')).body;
    assert.equal(path.resolve(cfg.harnessHome).toLowerCase(), path.resolve(running.home).toLowerCase(),
      'config must still point at the running home');

    const same = await setHome(running.home);
    assert.equal(same.body.ok, true);
    assert.equal(same.body.office.running, true);
  });
});
