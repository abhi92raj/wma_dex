// Browser ↔ server RPC wire format (src/core/rpcWire.ts): what Electron IPC keeps, JSON must too.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { encodeArgs, decodeArgs } = loadTs('src/core/rpcWire.ts');

const roundTrip = (args) => decodeArgs(JSON.parse(JSON.stringify(encodeArgs(args))));

test('undefined survives; real null is untouched', () => {
  const out = roundTrip(['a', undefined, null, 0, false]);
  assert.equal(out.length, 5);
  assert.equal(out[1], undefined);
  assert.equal(out[2], null);
  assert.equal(out[3], 0);
  assert.equal(out[4], false);
});

test('Uint8Array survives byte for byte (as base64), including large ones', () => {
  const bytes = new Uint8Array(200_000);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7) % 256;
  const [back] = roundTrip([bytes]);
  assert.ok(back instanceof Uint8Array, 'handlers check instanceof Uint8Array');
  assert.deepEqual(back, bytes);
});

test('ordinary objects that look tagged are not rewritten unless exact', () => {
  const [a, b] = roundTrip([{ $md: 'undefined', extra: 1 }, { $md: 'bytes' }]);
  assert.deepEqual(a, { $md: 'undefined', extra: 1 });
  assert.deepEqual(b, { $md: 'bytes' });
});
