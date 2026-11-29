'use strict';

/**
 * Auto-update state model.
 *
 * These cover the two rules that actually broke in the field:
 *   1. a re-check must never wipe out a staged "restart to update" (the 6h tick
 *      and the manual check both emit `checking` → `not-available`);
 *   2. every state maps to a button that says what it does — the v0.3.4-0.3.6
 *      builds could only ever say "open the releases page", which is what the
 *      founder hit when 0.3.6 shipped.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');

const { parseVersion, isNewer, reduceStatus, describeUpdate, pendingVersion, secondaryUpdateAction } =
  loadTs('src/shared/updateState.ts');

// NOTE (2026-11-29, Muse (Meta AI)): the update model was redesigned
// source-only — releases ship as source on GitHub and the app never
// downloads or installs anything (see the updateState.ts header). The
// download pipeline states (downloading / downloaded / available-manual),
// clampPercent and manualInstallSteps no longer exist; the tests below
// were rewritten to pin the current model with the same protective
// intent (a notice is never clobbered, every button does what it says,
// failures surface verbatim).

test('parseVersion accepts v-prefixed and bare semver, rejects junk', () => {
  assert.deepEqual(parseVersion('0.3.6'), [0, 3, 6]);
  assert.deepEqual(parseVersion('v0.3.6'), [0, 3, 6]);
  assert.deepEqual(parseVersion('1.10.2-beta.1'), [1, 10, 2]);
  assert.equal(parseVersion('nightly'), null);
  assert.equal(parseVersion(''), null);
});

test('isNewer compares numerically, not lexically', () => {
  assert.equal(isNewer('0.3.6', '0.3.5'), true);
  assert.equal(isNewer('v0.3.6', '0.3.5'), true);
  // The one a string compare gets wrong: '0.3.10' < '0.3.9' lexically.
  assert.equal(isNewer('0.3.10', '0.3.9'), true);
  assert.equal(isNewer('0.3.5', '0.3.6'), false);
  assert.equal(isNewer('0.3.6', '0.3.6'), false);
  assert.equal(isNewer('garbage', '0.3.6'), false);
});

test('pendingVersion names only a genuinely newer available release', () => {
  assert.equal(pendingVersion({ state: 'available', version: '0.3.7', url: 'https://x' }, '0.3.6'), '0.3.7');
  assert.equal(pendingVersion({ state: 'available', version: '0.3.6', url: 'https://x' }, '0.3.6'), null);
  assert.equal(pendingVersion({ state: 'available', version: '0.3.5', url: 'https://x' }, '0.3.6'), null);
  assert.equal(pendingVersion({ state: 'checking' }, '0.3.6'), null);
  assert.equal(pendingVersion(null, '0.3.6'), null);
});

test('a re-check never clobbers an available update notice', () => {
  const announced = { state: 'available', version: '0.3.7', url: 'https://x' };
  // The 6h tick: checking → not-available, both must lose to the notice.
  assert.deepEqual(reduceStatus(announced, { state: 'checking' }), announced);
  assert.deepEqual(reduceStatus(announced, { state: 'not-available' }), announced);
  // A transient network error mid-session must not drop the notice either.
  assert.deepEqual(reduceStatus(announced, { state: 'error', message: 'ETIMEDOUT' }), announced);
});

test('the pipeline moves forward for the same version', () => {
  let s = reduceStatus(null, { state: 'checking' });
  s = reduceStatus(s, { state: 'available', version: '0.3.7', url: 'https://x' });
  assert.equal(s.state, 'available');
  // Once a release is announced, late lower-rank results for the same
  // version must not walk the notice back.
  s = reduceStatus(s, { state: 'checking' });
  assert.equal(s.state, 'available');
  s = reduceStatus(s, { state: 'not-available' });
  assert.equal(s.state, 'available');
});

test('a genuinely newer release supersedes an announced one', () => {
  const announced = { state: 'available', version: '0.3.7', url: 'https://x' };
  const next = reduceStatus(announced, { state: 'available', version: '0.3.8', url: 'https://y' });
  assert.deepEqual(next, { state: 'available', version: '0.3.8', url: 'https://y' });
});

test('every actionable state offers the action its label promises', () => {
  const check = (status, expected) => {
    const v = describeUpdate(status, '0.3.6');
    assert.equal(v.action, expected.action, `action for ${status ? status.state : 'null'}`);
    if ('label' in expected) assert.equal(v.label, expected.label);
    if ('busy' in expected) assert.equal(v.busy, expected.busy);
  };

  // Idle / up-to-date: version only, but still clickable to check on demand —
  // the whole point of the founder's "tell me and let me trigger it" ask.
  check(null, { action: 'check', label: null, busy: false });
  check({ state: 'idle' }, { action: 'check', label: null });
  check({ state: 'not-available' }, { action: 'check', label: 'latest' });

  check({ state: 'checking' }, { action: 'none', busy: true });
  check({ state: 'available', version: '0.3.7', url: 'https://x' }, { action: 'open-release', busy: false });
  check({ state: 'just-updated', version: '0.3.6' }, { action: 'check', label: 'latest' });
  check({ state: 'error', message: 'boom' }, { action: 'check' });
});

test('labels name the version so the badge is self-explanatory', () => {
  const v = describeUpdate({ state: 'available', version: '0.3.7', url: 'https://x' }, '0.3.6');
  assert.match(v.label, /0\.3\.7/);
  assert.match(v.title, /0\.3\.7/);
  assert.equal(v.tone, 'ready');
});

test('the underlying failure reaches the tooltip instead of being swallowed', () => {
  // This is the regression guard for the v0.3.4-0.3.6 bug: the real error was
  // caught and dropped, leaving "open the releases page" with no explanation.
  const err = describeUpdate({ state: 'error', message: 'Cannot set properties of undefined' }, '0.3.6');
  assert.match(err.title, /Cannot set properties of undefined/);
  assert.equal(err.action, 'check');
});

// ---------------------------------------------------------------------------
// Settings → General "Updates" block (v0.3.9)
//
// The toolbar chip stays silent when nothing is happening, which is right for a
// chip and useless for someone who opened Settings *to ask*. These lock in the
// two things that make the block worth having: every state says something, and
// the states you can act on hand you a button that names the action.
// ---------------------------------------------------------------------------

const { describeUpdateSettings } = loadTs('src/shared/updateState.ts');

test('every update state produces a headline and a sentence', () => {
  const states = [
    null,
    { state: 'idle' },
    { state: 'checking' },
    { state: 'not-available' },
    { state: 'available', version: '0.4.0', url: 'https://x' },
    { state: 'just-updated', version: '0.4.0' },
    { state: 'error', message: 'ENOTFOUND github.com' }
  ];
  for (const s of states) {
    const v = describeUpdateSettings(s, '0.3.9');
    assert.ok(v.headline.length > 0, `no headline for ${s?.state ?? 'null'}`);
    assert.ok(v.detail.length > 0, `no detail for ${s?.state ?? 'null'}`);
  }
});

test('idle and up-to-date both offer a check, and say which version you are on', () => {
  const idle = describeUpdateSettings({ state: 'idle' }, '0.3.9');
  assert.equal(idle.action, 'check');
  assert.match(idle.button, /check for updates/i);
  assert.match(idle.headline, /0\.3\.9/);

  const latest = describeUpdateSettings({ state: 'not-available' }, '0.3.9');
  assert.equal(latest.action, 'check');
  assert.match(latest.headline, /0\.3\.9 is the latest/i);
  assert.match(latest.detail, /up to date/i);
});

test('an available update offers the release page, and names the version', () => {
  const avail = describeUpdateSettings({ state: 'available', version: '0.4.0', url: 'https://x' }, '0.3.9');
  assert.equal(avail.action, 'open-release');
  assert.match(avail.button, /open release page/i);
  assert.equal(avail.tone, 'ready');
  assert.match(avail.headline, /0\.4\.0/);
  // Source-only releases: the detail tells the person to build it the way
  // they built this one, never to download an installer.
  assert.match(avail.detail, /source/i);
});

test('an available update keeps check-again as its secondary action', () => {
  assert.equal(secondaryUpdateAction({ state: 'available', version: '0.4.0', url: 'https://x' }), 'check');
  assert.equal(secondaryUpdateAction({ state: 'checking' }), null);
  assert.equal(secondaryUpdateAction(null), null);
});

test('the checking state has no button to press', () => {
  assert.equal(describeUpdateSettings({ state: 'checking' }, '0.3.9').button, null);
  assert.equal(describeUpdateSettings({ state: 'checking' }, '0.3.9').busy, true);
  assert.equal(describeUpdate({ state: 'checking' }, '0.3.9').action, 'none');
});

test('failures reach Settings verbatim, same as the tooltip', () => {
  const err = describeUpdateSettings({ state: 'error', message: 'ENOTFOUND github.com' }, '0.3.9');
  assert.match(err.detail, /ENOTFOUND github\.com/);
  assert.equal(err.action, 'check');

  assert.match(err.headline, /failed/i);
});

test('just-updated in Settings says freshly updated and still offers a check', () => {
  const v = describeUpdateSettings({ state: 'just-updated', version: '0.4.5' }, '0.4.5');
  assert.match(v.detail, /freshly updated/i);
  assert.equal(v.action, 'check');
});

test('just-updated is quiet on the badge and loses to a newer available release', () => {
  const v = describeUpdate({ state: 'just-updated', version: '0.4.5' }, '0.4.5');
  assert.equal(v.label, 'latest');
  const next = reduceStatus(
    { state: 'just-updated', version: '0.4.5' },
    { state: 'available', version: '0.4.6' }
  );
  assert.equal(next.state, 'available');
});
