#!/usr/bin/env node
/**
 * Runs the unit suite (test/*.test.cjs) and compares failures with a committed baseline.
 *
 * The upstream repo ships with known failing tests (stale source checks, and symlink tests that
 * need Windows Developer Mode). A plain `npm run test:focused` therefore always fails, which
 * hides NEW breakage. This script passes when nothing outside the baseline fails.
 *
 *   node tools/check-test-baseline.cjs            # check (exit 1 on new failures)
 *   node tools/check-test-baseline.cjs --update   # rewrite the baseline from this run
 *
 * Baseline file: test/baseline-failures.txt (one normalized test name per line).
 */
'use strict';
const { spawnSync } = require('node:child_process');
const { readFileSync, writeFileSync, existsSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = join(__dirname, '..');
const BASELINE = join(ROOT, 'test', 'baseline-failures.txt');
const update = process.argv.includes('--update');

const files = readdirSync(join(ROOT, 'test'))
  .filter((f) => f.endsWith('.test.cjs'))
  .map((f) => join('test', f));

const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], {
  cwd: ROOT,
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024
});
const tap = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;

const normalize = (name) => name.replace(/\\\\/g, '/').replace(/\\/g, '/').trim();
const failures = new Set();
for (const line of tap.split(/\r?\n/)) {
  const m = /^\s*not ok \d+ - (.+?)(\s+#.*)?$/.exec(line);
  if (m) failures.add(normalize(m[1]));
}
const total = /# tests (\d+)/.exec(tap)?.[1] ?? '?';
const pass = /# pass (\d+)/.exec(tap)?.[1] ?? '?';

if (update) {
  const sorted = [...failures].sort();
  writeFileSync(
    BASELINE,
    `# Known failing unit tests (see docs/WEB_PORT_PROGRESS.md §3). Regenerate with\n` +
      `# node tools/check-test-baseline.cjs --update — only when a change is intended and reviewed.\n` +
      sorted.join('\n') + '\n',
    'utf8'
  );
  console.log(`Baseline written: ${sorted.length} failing tests (${pass}/${total} pass).`);
  process.exit(0);
}

if (!existsSync(BASELINE)) {
  console.error('No baseline file. Run with --update first.');
  process.exit(2);
}
const baseline = new Set(
  readFileSync(BASELINE, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
);

const added = [...failures].filter((f) => !baseline.has(f)).sort();
const fixed = [...baseline].filter((f) => !failures.has(f)).sort();

console.log(`Unit tests: ${pass}/${total} pass, ${failures.size} failing, ${baseline.size} in baseline.`);
if (fixed.length) {
  console.log(`\nNo longer failing (${fixed.length}) — consider --update after review:`);
  for (const f of fixed) console.log(`  + ${f}`);
}
if (added.length) {
  console.error(`\nNEW failures (${added.length}):`);
  for (const f of added) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('\nOK: no new failures.');
