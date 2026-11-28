// The browser's upload path: drop:saveFile over WS RPC with the bytes encoding of core/rpcWire.ts.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { connect } from './_ws-rpc.mjs';

let c;
const saved = [];
describe('Uploads (drop:saveFile) over WS RPC', () => {
  before(async () => { c = await connect(); });
  after(() => {
    c?.assertWireRule(); c?.close();
    for (const p of saved) { try { fs.rmSync(p, { force: true }); } catch { /* best-effort */ } }
  });

  it('saves the exact bytes and returns a path the agent can read', async () => {
    const bytes = new Uint8Array(70_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31) % 256; // includes 0x00 and high bytes
    const r = await c.rpc('drop:saveFile', 'report.pdf', bytes);
    assert.equal(r.ok, true, JSON.stringify(r));
    saved.push(r.file.path);
    assert.equal(r.file.name, 'report.pdf');
    assert.ok(path.isAbsolute(r.file.path));
    assert.deepEqual(new Uint8Array(fs.readFileSync(r.file.path)), bytes, 'bytes must round-trip exactly');
  });

  it('a name cannot place the file outside the drops folder', async () => {
    const r = await c.rpc('drop:saveFile', '../../evil\\..\\x.txt', new Uint8Array([1, 2, 3]));
    assert.equal(r.ok, true);
    saved.push(r.file.path);
    assert.ok(!r.file.name.includes('/') && !r.file.name.includes('\\'), r.file.name);
    assert.equal(path.basename(path.dirname(r.file.path)), 'cth-drops');
  });

  it('empty or missing bytes are refused', async () => {
    assert.equal((await c.rpc('drop:saveFile', 'empty.txt', new Uint8Array(0))).ok, false);
    assert.equal((await c.rpc('drop:saveFile', 'nobytes.txt', 'not bytes')).ok, false);
  });
});
