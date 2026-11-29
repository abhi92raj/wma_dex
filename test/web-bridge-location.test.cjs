// The HTML location guard — Muse (Meta AI), 2026-11-29.
//
// The web bridge reaches the app server on the page's OWN origin (the
// WebSocket URL is built from window.location.host), so the built HTML
// opened from disk (file://) could never work — and used to fail
// silently, hanging on the splash screen. These pins keep the loud,
// helpful failure in place.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ROOT = join(__dirname, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('the bridge refuses a file:// location, loudly, instead of hanging on the splash', () => {
  const client = read('src/renderer/src/api/client.ts');
  assert.match(client, /window\.location\.protocol === 'file:' \|\| !window\.location\.host/,
    'installWebBridge checks the page location before connecting');
  assert.match(client, /#cth-splash \.hint/, 'the failure is written into the splash the user is staring at');
  assert.match(client, /npm run start:web/, 'and names the way out');
  assert.match(client, /127\.0\.0\.1:3001/, 'with the address to open');
  // The guard must run BEFORE the bridge is created, or the reconnect loop spins.
  const guardAt = client.indexOf("protocol === 'file:'");
  const bridgeAt = client.indexOf('new WebSocketBridge()');
  assert.ok(guardAt !== -1 && bridgeAt !== -1 && guardAt < bridgeAt, 'guard precedes bridge creation');
  // And the reason it exists stays true: the socket is same-origin.
  assert.match(client, /window\.location\.host}\/ws/, 'the WS url is built from the page host');
});

test('the supported way in stays intact: start:web preflights the build and serves one origin', () => {
  const start = read('tools/start-web.cjs');
  assert.match(start, /has no index\.html\. Run "npm run build:web" first/, 'start:web refuses a missing build');
  assert.match(start, /127\.0\.0\.1/, 'and serves on loopback');
  const server = read('src/server/index.ts');
  assert.match(server, /serveWebApp\(webDist\)/, 'the server serves the built app on its own port — one origin');
});
