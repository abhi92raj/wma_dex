#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const outfile = path.join(root, 'out', 'server', 'index.cjs');

esbuild.build({
  entryPoints: [path.join(root, 'src', 'server', 'index.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['node-pty', 'better-sqlite3', 'libsodium-wrappers', 'ws'],
  define: { __MD_APP_VERSION__: JSON.stringify(pkg.version) },
  logLevel: 'info'
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
