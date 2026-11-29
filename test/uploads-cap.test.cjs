'use strict';

// Upload size cap (QA §1/§5, added 2026-11-29, Muse): drop:saveFile must
// reject a file larger than the cap with a clear error, and persist a small
// file byte-for-byte. The handler is shared by Electron main and the web
// server; in the browser every attachment travels this path.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { registerUploadsIpc } = loadTs('src/main/ipc/uploads.ts');

function fakeIpc() {
  const handlers = new Map();
  return { handlers, handle: (channel, fn) => handlers.set(channel, fn) };
}

test('drop:saveFile rejects over-cap uploads and persists small ones', async () => {
  const ipc = fakeIpc();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'md-drops-'));
  registerUploadsIpc(ipc, { tempDir: () => tmp });
  const save = ipc.handlers.get('drop:saveFile');
  assert.ok(save, 'handler registered');

  const small = await save(null, 'note.txt', new Uint8Array([104, 105]));
  assert.equal(small.ok, true);
  assert.equal(fs.readFileSync(small.file.path, 'utf8'), 'hi');

  const overCap = new Uint8Array(64 * 1024 * 1024 + 1);
  const big = await save(null, 'big.bin', overCap);
  assert.equal(big.ok, false);
  assert.match(big.error, /too large/i);

  const empty = await save(null, 'empty.bin', new Uint8Array(0));
  assert.equal(empty.ok, false);

  fs.rmSync(tmp, { recursive: true, force: true });
});
