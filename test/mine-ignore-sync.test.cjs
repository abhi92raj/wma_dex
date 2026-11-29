'use strict';

/**
 * The list of files kept out of an agent's mempalace/git index exists TWICE:
 * `src/main/hive.ts` writes it when an agent spawns, `src/main/memory.ts` writes
 * it on every mine cycle — and only the latter reaches agents that are not
 * currently running. Both carry a "MUST STAY IN SYNC" comment, which is exactly
 * the kind of invariant that drifts silently: adding a line to one file alone
 * has no visible symptom until a repo bloats again (PR #128: 7.5GB of .git from
 * versioned Codex transcripts). Pin it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the ignore list lives once, in shared/hiveRepo, and both writers import it', () => {
  // The duplication this file was written to pin is gone — properly:
  // hive.ts and memory.ts both import AGENT_IGNORE_LINES from
  // src/shared/hiveRepo.ts, so there is one list and nothing to drift.
  // The test now pins THAT: neither writer may grow its own copy again,
  // and the shared list keeps the entries that matter. Updated
  // 2026-11-29 by Muse (Meta AI).
  const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  for (const rel of ['src/main/hive.ts', 'src/main/memory.ts']) {
    const src = read(rel);
    assert.match(src, /AGENT_IGNORE_LINES.*from '..\/shared\/hiveRepo'|from '..\/shared\/hiveRepo'/, `${rel} does not import the shared list`);
    assert.ok(src.includes('AGENT_IGNORE_LINES'), `${rel} does not use AGENT_IGNORE_LINES`);
    assert.doesNotMatch(src, /const (MINE|AGENT)_IGNORE_LINES = \[/, `${rel} grew its own copy of the list`);
  }
  // The shared list itself, loaded for real (its literal carries comments,
  // so it cannot be scraped as JSON).
  const loadTs = require('./load-ts.cjs');
  const { AGENT_IGNORE_LINES } = loadTs('src/shared/hiveRepo.ts');
  assert.ok(Array.isArray(AGENT_IGNORE_LINES) && AGENT_IGNORE_LINES.length > 0, 'the shared list is empty');
  assert.ok(AGENT_IGNORE_LINES.includes('.codex/'), 'Codex homes must stay out of the index');
});
