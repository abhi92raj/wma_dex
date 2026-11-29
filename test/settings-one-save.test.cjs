'use strict';

// A1: one Save button. Settings used to persist three different ways — toggles
// wrote on click, some sections had their own Save, a couple of fields saved on
// blur — and nothing told the user which kind they were looking at.
//
// SettingsModal is a 2000-line TSX with a wide import graph, so these read the
// source rather than mounting it. That is the existing house pattern for this
// file, and it holds the RULE, which is what actually regressed.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const MODAL = read('src/renderer/src/components/SettingsModal.tsx');

test('there is exactly one writer of config in the whole modal', () => {
  const calls = MODAL.match(/window\.cth\.updateConfig\(/g) ?? [];
  assert.equal(calls.length, 1,
    `${calls.length} updateConfig calls — every setting must go through saveAll`);
});

test('the one writer is saveAll, and it sends a single merged patch', () => {
  const i = MODAL.indexOf('const saveAll');
  assert.ok(i > 0, 'saveAll is gone');
  const body = MODAL.slice(i, MODAL.indexOf('\n  };', i));
  assert.match(body, /window\.cth\.updateConfig\(patch\)/,
    'saveAll must write one patch, not several calls');
  for (const part of ['maxTurnsPatch()', 'budgetPatch()', '...pending']) {
    assert.ok(body.includes(part), `saveAll does not include ${part}`);
  }
});

test('toggles stage their change instead of writing it', () => {
  // The specific toggles that used to persist the instant you clicked them.
  for (const key of ['strongKeepalive', 'autoMode', 'orchestratorMaySpawn',
                     'semanticMemory', 'autoUpdate', 'telemetryEnabled']) {
    const re = new RegExp(`stage\\(\\{ ${key}:`);
    assert.match(MODAL, re, `${key} is not staged`);
  }
});

test('closing with staged changes asks first, instead of dropping them', () => {
  assert.match(MODAL, /const requestClose/, 'no close guard');
  const i = MODAL.indexOf('const requestClose');
  const body = MODAL.slice(i, i + 300);
  assert.match(body, /dirty/, 'the guard does not check for staged changes');
  assert.match(body, /window\.confirm/, 'the guard does not actually ask');
  // And the footer button must use it, not raw onClose.
  assert.match(MODAL, /onClick=\{requestClose\}/, 'the footer Close bypasses the guard');
});

test('the footer offers Save, and it is the only Save left in the modal', () => {
  assert.match(MODAL, /onClick=\{\(\) => void saveAll\(\)\}/, 'no footer Save');
  // The per-section Save buttons this replaced are gone.
  assert.doesNotMatch(MODAL, /onClick=\{saveBudget\}/, 'the budget Save button is back');
  assert.doesNotMatch(MODAL, /onBlur=\{\(\) => void saveMaxTurns\(\)\}/, 'maxTurns saves on blur again');
});

// --- the two deliberate exceptions ------------------------------------------

test('API keys are staged as draft tasks now, and Save runs them', () => {
  // This exception was RETIRED by design: keys used to save immediately
  // because the write-only broker left nothing to diff — the draft-task
  // mechanism (settings/providerKeys.ts) solved exactly that, so a typed
  // key is now a task the footer Save runs, like every other change. The
  // broker stays write-only; only the timing changed. Pin the new rule so
  // an immediate save cannot creep back. Updated 2026-11-29 by Muse
  // (Meta AI).
  const keys = read('src/renderer/src/components/settings/providerKeys.ts');
  assert.match(keys, /keyTask\(/, 'provider keys are no longer draft tasks');
  assert.match(MODAL, /draft\.setTask\(keyTaskId\('openai'\)/, 'the voice key is not staged as a draft task');
  assert.doesNotMatch(MODAL, /saveOpenAiVoiceKey/, 'the voice key saves immediately again');
});

test('Free Flow is gone from Settings entirely', () => {
  // The second exception is moot: Free Flow was removed from the whole
  // codebase (renderer, preload, main) — only locale strings remain. Pin
  // the absence so a half-removed surface cannot silently return here.
  // Updated 2026-11-29 by Muse (Meta AI).
  assert.doesNotMatch(MODAL, /freeflow/i, 'freeflow is back in the modal');
});

// --- A2: Connections tidying -------------------------------------------------

test('the section heading is defined once, not written out seventeen times', () => {
  // The style kit moved out of the modal into settings/classicChrome.ts
  // (settingsKit) when Settings was decomposed; "defined once" now means
  // once THERE and nowhere in the modal. Updated 2026-11-29 by Muse
  // (Meta AI).
  const kit = read('src/renderer/src/components/settings/classicChrome.ts');
  const lit = /fontFamily: 'var\(--cth-font-display\)', fontSize: 8, lineHeight: '12px',/g;
  assert.equal((kit.match(lit) ?? []).length, 1, 'the heading style is not defined exactly once in the kit');
  assert.equal((MODAL.match(lit) ?? []).length, 0, 'an inline heading copy is back in the modal');
  assert.match(MODAL, /sectionHead/, 'the modal no longer reads the kit heading');
});

test('the divider between Connections sections is defined once too', () => {
  const kit = read('src/renderer/src/components/settings/classicChrome.ts');
  assert.match(kit, /rule: \{ height: 2, background: 'var\(--cth-ink-300\)' \}/, 'the kit lost the one divider');
  const inline = MODAL.match(/\{\{ height: 2, background: 'var\(--cth-ink-300\)' \}\}/g) ?? [];
  assert.equal(inline.length, 0, 'an inline divider survived the extraction');
});

test('no integration was removed from Connections', () => {
  // The founder was explicit: nothing is deleted from this tab. The tab
  // was decomposed into settings/ section files — Slack lives in
  // ConnectionsSection.tsx, inbound webhooks in InboundIntegrations.tsx —
  // so the check follows them there. Updated 2026-11-29 by Muse (Meta AI).
  const conn = read('src/renderer/src/components/settings/ConnectionsSection.tsx');
  assert.ok(conn.includes('settings.connections.slackWay'), 'the Slack way vanished from Connections');
  assert.match(conn, /slackStart|slackStop/, 'the Slack lifecycle controls are gone');
  const inbound = read('src/renderer/src/components/settings/InboundIntegrations.tsx');
  assert.match(inbound, /WEBHOOKS_TASK|saveWebhooks/, 'the webhooks surface vanished from Connections');
});
