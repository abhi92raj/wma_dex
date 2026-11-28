#!/usr/bin/env node
/**
 * Builds docs/build/ALL-IN-ONE.md: BUILD.md + every docs/build/*.md in reading order, as one
 * document for LLMs that take a single upload. Generated — edit the sources, then run
 * `npm run docs:bundle`.
 */
'use strict';
const { readFileSync, writeFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const ROOT = join(__dirname, '..');
const DIR = join(ROOT, 'docs', 'build');
const OUT = join(DIR, 'ALL-IN-ONE.md');

// Reading order. Any other .md in docs/build is appended (sorted) so nothing is ever left out.
// The repo maps are regenerated first, so the bundle never carries stale line numbers.
require('./gen-repo-map.cjs');

const ORDER = [
  'BUILD.md',
  'docs/build/00-project-brief.md',
  'docs/build/progress.md',
  'docs/build/repo-guide.md',
  'docs/build/repo-map.md',
  'docs/build/01-setup-and-gates.md',
  'docs/build/02-verify-steps-0-2.md',
  'docs/build/step-3-office-engine.md',
  'docs/build/step-4-shared-ipc.md',
  'docs/build/step-5-browser-replacements.md',
  'docs/build/step-6-orchestration-observability.md',
  'docs/build/step-7-packaging.md',
  'docs/build/prompts.md',
  'docs/build/qa-checklist.md',
  'docs/build/review-and-architecture.md'
];
const extras = readdirSync(DIR)
  // repo-files.md is a 65 KB search index — kept out of the bundle on purpose.
  .filter((f) => f.endsWith('.md') && f !== 'ALL-IN-ONE.md' && f !== 'repo-files.md')
  .map((f) => `docs/build/${f}`)
  .filter((f) => !ORDER.includes(f))
  .sort();
const files = [...ORDER, ...extras];

/** Push every markdown heading down one level, except inside fenced code blocks. */
function demote(md) {
  let fence = null;
  return md
    .split(/\r?\n/)
    .map((line) => {
      const f = /^\s*(```|~~~)/.exec(line);
      if (f) {
        if (!fence) fence = f[1];
        else if (line.trim().startsWith(fence)) fence = null;
        return line;
      }
      if (!fence && /^#{1,5} /.test(line)) return `#${line}`;
      return line;
    })
    .join('\n');
}

const anchor = (s) => s.toLowerCase().replace(/[^a-z0-9 -]/g, '').trim().replace(/ /g, '-');

const parts = [];
const toc = [];
files.forEach((rel, i) => {
  const body = readFileSync(join(ROOT, rel), 'utf8').trim();
  const title = `Part ${i + 1} — ${rel}`;
  toc.push(`${i + 1}. [${rel}](#${anchor(title)})`);
  parts.push(`# ${title}\n\n${demote(body)}\n`);
});

const header = [
  '# Munder Difflin Web Build — All-in-one',
  '',
  '> **Generated file — do not edit.** Source: `BUILD.md` and `docs/build/*.md`.',
  '> Regenerate with `npm run docs:bundle`.',
  `> Generated: ${new Date().toISOString().slice(0, 10)}. Status is only as fresh as \`progress.md\` was at that time.`,
  '>',
  '> **For an LLM reading this:** Part 2 (project brief) contains hard rules you must follow.',
  '> Part 3 (progress) says what is already done. Work on one step at a time, as asked by the user.',
  '> Links between files point to the original repo paths; every linked file is included below.',
  '',
  '## Contents',
  '',
  ...toc,
  '',
  '---',
  ''
].join('\n');

writeFileSync(OUT, header + '\n' + parts.join('\n---\n\n'), 'utf8');
console.log(`Wrote ${OUT.replace(ROOT + require('node:path').sep, '')} (${files.length} files).`);
