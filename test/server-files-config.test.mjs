// Shared files/git/config handlers and web-only channels over WS RPC, as the browser calls them.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect, rest } from './_ws-rpc.mjs';

let c;
let root;

describe('Files, git, config and folder picker over WS RPC', () => {
  before(async () => {
    c = await connect();
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'md-files-'));
    fs.writeFileSync(path.join(root, 'hello.txt'), 'hello from test', 'utf8');
    fs.mkdirSync(path.join(root, 'sub'));
  });
  after(() => {
    c?.assertWireRule();
    c?.close();
    try { fs.rmSync(root, { recursive: true, force: true }); } catch { /* best-effort */ }
  });

  it('web:listFolders lists subfolders (folder picker backend)', async () => {
    const r = await c.rpc('web:listFolders', root);
    assert.equal(r.ok, true);
    assert.equal(path.resolve(r.path).toLowerCase(), path.resolve(root).toLowerCase());
    assert.ok(r.folders.some((f) => f.name === 'sub'), 'sub folder listed');
    assert.ok(!r.folders.some((f) => f.name === 'hello.txt'), 'files are not listed');
    assert.ok(typeof r.home === 'string' && r.home.length > 0);
    const bad = await c.rpc('web:listFolders', path.join(root, 'nope'));
    assert.equal(bad.ok, false);
  });

  it('fs:* read/write/list inside a root, and refuse to escape it', async () => {
    const list = await c.rpc('fs:listDir', root, '');
    assert.equal(list.ok, true);
    assert.ok(list.entries.some((e) => e.name === 'hello.txt'));
    const read = await c.rpc('fs:readFile', root, 'hello.txt');
    assert.equal(read.ok, true);
    assert.equal(read.content, 'hello from test');
    const w = await c.rpc('fs:writeFile', root, 'new.txt', 'written');
    assert.equal(w.ok, true);
    assert.equal(fs.readFileSync(path.join(root, 'new.txt'), 'utf8'), 'written');
    const esc = await c.rpc('fs:readFile', root, '../../../../Windows/win.ini');
    assert.equal(esc.ok, false, 'path containment must hold');
    const badArgs = await c.rpc('fs:readFile', 42, 'x');
    assert.equal(badArgs.ok, false);
  });

  it('fs:trash is refused in the browser version and never deletes permanently', async () => {
    const r = await c.rpc('fs:trash', root, 'hello.txt');
    assert.equal(r.ok, false);
    assert.match(String(r.error), /trash/i);
    assert.ok(fs.existsSync(path.join(root, 'hello.txt')), 'file must still exist');
  });

  it('git:* and tools:status answer through the shared handlers', async () => {
    assert.equal(await c.rpc('git:isRepo', root), false);
    const st = await c.rpc('tools:status');
    assert.equal(typeof st, 'object');
  });

  it('config:setAgentTokenCap sets and clears a cap; replies and broadcasts are redacted', async () => {
    const changed = c.waitFor('config:changed', (args) => args[0]?.agentTokenCaps?.['test-agent'] === 1234);
    const cfg = await c.rpc('config:setAgentTokenCap', 'test-agent', 1234);
    assert.equal(cfg.agentTokenCaps['test-agent'], 1234);
    for (const secret of ['slackBotToken', 'slackAppToken', 'slackSigningSecret', 'webhookSecret']) {
      assert.equal(secret in cfg, false, `${secret} must not be returned`);
    }
    const [broadcast] = await changed;
    assert.equal('webhookSecret' in broadcast, false, 'broadcast must be redacted');
    assert.equal(typeof broadcast.hasWebhookSecret, 'boolean');

    const cleared = await c.rpc('config:setAgentTokenCap', 'test-agent', undefined);
    assert.equal(cleared.agentTokenCaps?.['test-agent'], undefined);
    await assert.rejects(() => c.rpc('config:setAgentTokenCap', 'test-agent', -5), /invalid agent token cap/i);
  });

  it('PATCH /api/config does not persist the redaction flags a tab sends back', async () => {
    const r = await rest('/api/config', { method: 'PATCH', body: JSON.stringify({ hasSlackBotToken: true, notifications: false }) });
    assert.equal(r.status, 200);
    const cfgFile = path.join(process.env.MD_DATA_DIR, 'config.json');
    if (fs.existsSync(cfgFile)) {
      const raw = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      assert.equal('hasSlackBotToken' in raw, false);
    }
  });
});
