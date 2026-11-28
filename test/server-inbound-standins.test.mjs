// Slack/webhooks/Telegram/trigger history in the browser: honest stand-ins (src/server/inboundStandIns.ts)
// instead of "Unknown method". Reads work; starting, saving or sending is refused with the reason.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from './_ws-rpc.mjs';

let c;
describe('Inbound stand-ins over WS RPC', () => {
  before(async () => { c = await connect(); });
  after(() => { c?.assertWireRule(); c?.close(); });

  it('status calls answer in the shapes the screens expect, saying why nothing runs', async () => {
    const slack = await c.rpc('slack:status');
    assert.equal(slack.running, false);
    assert.ok(['polling', 'socket', 'webhook'].includes(slack.mode));
    assert.match(slack.lastError, /desktop app/);
    const hooks = await c.rpc('webhooks:status');
    assert.equal(hooks.running, false);
    assert.ok(Array.isArray(hooks.endpoints));
    assert.deepEqual(await c.rpc('webhook:status'), { running: false });
  });

  it('reads come from the same files as the desktop app', async () => {
    assert.ok(Array.isArray(await c.rpc('webhooks:list')));
    assert.ok(Array.isArray(await c.rpc('triggerHistory:list')));
    assert.ok(Array.isArray(await c.rpc('slack:history')));
    assert.deepEqual(await c.rpc('triggerHistory:clear', 'webhook'), { ok: true });
  });

  it('anything that would start, save or send is refused with the reason', async () => {
    for (const ch of ['slack:start', 'slack:test', 'slack:setConfig', 'webhooks:save', 'webhooks:retry', 'webhook:start', 'telegram:setWebhook']) {
      const r = await c.rpc(ch, {});
      assert.equal(r.ok, false, ch);
      assert.match(r.error, /desktop app/, ch);
    }
    assert.equal((await c.rpc('slack:reply', { channel: 'C1', thread_ts: '1', text: 'x' })).ok, false);
    assert.equal(await c.rpc('triggerHistory:decide', { id: 'x', decision: 'approved' }), null);
    assert.equal((await c.rpc('app:resetAll')).ok, false, 'reset is never available from a browser tab');
  });
});
