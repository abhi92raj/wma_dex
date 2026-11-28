// Integrations over WS RPC (src/main/ipc/integrations.ts). The point to prove: a saved key never
// comes back to the browser (list is redacted, test returns only a status).
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { connect } from './_ws-rpc.mjs';

let c;
const SECRET = 'sk-test-DO-NOT-LEAK-1234567890';

describe('Integrations over WS RPC', () => {
  before(async () => { c = await connect(); });
  after(() => { c?.assertWireRule(); c?.close(); });

  it('templates and an empty list answer', async () => {
    const templates = await c.rpc('integrations:templates');
    assert.ok(Array.isArray(templates) && templates.length > 0);
    assert.ok(Array.isArray(await c.rpc('integrations:list')));
  });

  it('save a record with a key; the list never returns the key', async () => {
    const save = await c.rpc('integrations:save', {
      record: { id: 'test-int', label: 'Test API', kind: 'custom-rest', baseUrl: 'https://api.example.com', authType: 'bearer', enabled: true },
      secret: SECRET
    });
    assert.equal(save.ok, true, JSON.stringify(save));
    const list = await c.rpc('integrations:list');
    assert.ok(list.some((r) => r.id === 'test-int'), 'saved record listed');
    assert.equal(JSON.stringify(list).includes(SECRET), false, 'the key must never reach the browser');
    const activity = await c.rpc('integrations:activity', 'test-int');
    assert.ok(Array.isArray(activity));
    const kc = await c.rpc('integrations:keyCheck');
    assert.equal(JSON.stringify(kc).includes(SECRET), false);
  });

  it('a connection test refuses a path that escapes the base URL (no secret sent)', async () => {
    const r = await c.rpc('integrations:test', { id: 'test-int', path: 'https://evil.example/steal' });
    assert.equal(r.ok, false);
    assert.equal(JSON.stringify(r).includes(SECRET), false);
  });

  it('remove deletes the record', async () => {
    const r = await c.rpc('integrations:remove', { id: 'test-int' });
    assert.equal(r.ok, true, JSON.stringify(r));
    const list = await c.rpc('integrations:list');
    assert.equal(list.some((x) => x.id === 'test-int'), false);
  });
});
