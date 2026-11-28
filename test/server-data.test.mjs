// Shared data handlers (src/main/ipc/data.ts) over WS RPC, exactly as the browser calls them.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from './_ws-rpc.mjs';

let c;
describe('Data handlers over WS RPC (knowledge, history, triggers, skills, worktrees, app info)', () => {
  before(async () => { c = await connect(); });
  after(() => { c?.assertWireRule(); c?.close(); });

  it('kg:* — status, search, get, list, remove (same rules as desktop)', async () => {
    const st = await c.rpc('kg:status');
    assert.equal(typeof st, 'object');
    assert.deepEqual(await c.rpc('kg:search', '   '), [], 'a blank query returns nothing');
    assert.equal(await c.rpc('kg:get', ''), null);
    assert.deepEqual(await c.rpc('kg:remove', ''), { ok: false });
    assert.ok(Array.isArray(await c.rpc('kg:list')));
  });

  it('history:* — add, list, search', async () => {
    const add = await c.rpc('history:add', { agentId: 'hist-agent', cwd: null, text: 'unique-history-line-42' });
    assert.equal(add.ok, true);
    const list = await c.rpc('history:list', 'hist-agent', 10);
    assert.ok(JSON.stringify(list).includes('unique-history-line-42'));
    const found = await c.rpc('history:search', 'unique-history-line-42', 5);
    assert.ok(JSON.stringify(found).includes('unique-history-line-42'));
    assert.equal((await c.rpc('history:add', { agentId: 1 })).ok, false);
  });

  it('triggers:setContext clamps a runaway timer like the desktop app (shared sanitiser)', async () => {
    const before = await c.rpc('triggers:getContext');
    assert.equal(typeof before, 'object');
    const next = await c.rpc('triggers:setContext', { compact: { enabled: true, everyMs: 5 } });
    assert.ok(next.compact.everyMs >= 60_000, `everyMs must be clamped, got ${next.compact.everyMs}`);
    await assert.rejects(() => c.rpc('triggers:setContext', { compact: { message: 'x'.repeat(100_000) } }), /longer than/);
  });

  it('app:info, dev:noGod, telemetry and usage answer', async () => {
    const info = await c.rpc('app:info');
    assert.match(info.version, /^\d+\.\d+\.\d+/);
    assert.equal(typeof info.changelog, 'string');
    assert.equal(await c.rpc('dev:noGod'), false);
    assert.equal(typeof await c.rpc('telemetry:snapshot'), 'object');
    assert.ok(Array.isArray(await c.rpc('telemetry:spans', 'nobody')));
    assert.equal(await c.rpc('telemetry:usage', 42), null);
  });

  it('skills, worktrees and missions answer through the shared handlers', async () => {
    assert.ok(Array.isArray(await c.rpc('skills:local')));
    assert.equal((await c.rpc('skills:install', 1, 2)).ok, false, 'bad request refused');
    assert.equal((await c.rpc('skills:reveal', 'C:\\Windows\\System32')).ok, false, 'outside a skills dir refused');
    assert.ok(Array.isArray(await c.rpc('worktrees:list')));
    assert.equal(await c.rpc('worktrees:work', ''), null);
    assert.ok(Array.isArray(await c.rpc('missions:list')));
  });
});
