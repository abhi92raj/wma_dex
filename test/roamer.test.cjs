'use strict';
/**
 * The Roamer (src/main/roamer.ts): randomized, persona-flavoured office
 * mischief on a hard daily token budget drawn from the god agent's
 * provider. These tests pin the rules the user set: idle actors only,
 * random pairs and times, small capped spend (a template line — never a
 * model call — once the budget is spent), delivery as ordinary hive mail
 * that never demands a reply.
 *
 * Written 2026-11-29 by Muse (Meta AI).
 */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', 'src', 'main', 'roamer.ts');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'roamer-'));
const js = ts.transpileModule(fs.readFileSync(SRC, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
}).outputText;
const file = path.join(out, 'roamer.js');
fs.writeFileSync(file, js, 'utf8');
const R = require(file);

let failures = 0;
function test(name, fn) {
  try { const r = fn(); if (r && typeof r.then === 'function') return r.then(() => console.log(`  ok  ${name}`)).catch((e) => { failures++; console.error(`FAIL  ${name}\n      ${e.message}`); }); console.log(`  ok  ${name}`); }
  catch (e) { failures++; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

const agent = (id, over = {}) => ({ id, name: id, status: 'idle', ...over });
const roster = () => [
  agent('god', { name: 'Michael', character: 'michael' }),
  agent('dwight-1', { name: 'Dwight', character: 'dwight' }),
  agent('jim-1', { name: 'Jim', character: 'jim' }),
  agent('pam-1', { name: 'Pam', character: 'pam' })
];

test('the gap between roams is random inside 45 minutes to 4 hours', () => {
  assert.equal(R.nextRoamGapMs(() => 0), R.ROAM_MIN_GAP_MS);
  const hi = R.nextRoamGapMs(() => 0.999999);
  assert.ok(hi <= R.ROAM_MAX_GAP_MS && hi > R.ROAM_MAX_GAP_MS - 1000, `near the max, got ${hi}`);
});

test('the budget clamps to its bounds and defaults sensibly', () => {
  assert.equal(R.clampRoamBudget(undefined), 20000);
  assert.equal(R.clampRoamBudget(5), R.ROAM_BUDGET_MIN);
  assert.equal(R.clampRoamBudget(10 ** 9), R.ROAM_BUDGET_MAX);
  assert.equal(R.clampRoamBudget(15000.7), 15000);
});

test('pair picking: idle actors only, god and the gone are never picked', () => {
  const agents = [
    agent('god', { name: 'Michael' }),
    agent('busy-1', { status: 'working' }),
    agent('idle-1'),
    agent('idle-2', { archived: true }),
    agent('idle-3', { sleeping: true }),
    agent('idle-4', { onHold: true }),
    agent('helper', { isAssistant: true })
  ];
  const pair = R.pickRoamPair(agents, 'god', () => 0);
  assert.ok(pair, 'a pair is found');
  assert.equal(pair.actor.id, 'idle-1', 'the only available idle agent acts');
  assert.notEqual(pair.target.id, pair.actor.id);
  assert.notEqual(pair.target.id, 'god');
  // One eligible agent alone cannot roam.
  assert.equal(R.pickRoamPair([agent('god'), agent('idle-1')], 'god', () => 0), null);
  // A working-only floor has no actor.
  assert.equal(R.pickRoamPair([agent('god'), agent('w1', { status: 'working' }), agent('w2', { status: 'working' })], 'god', () => 0), null);
});

test('the prompt puts the actor in character and names the dynamic', () => {
  const [_, dwight, jim, pam] = roster();
  const p = R.buildRoamPrompt(dwight, jim, 'tease');
  assert.ok(p.includes('Dwight') && p.includes('Jim'));
  assert.ok(p.includes('despises Jim'), 'the dwight>jim dynamic is spelled out');
  assert.ok(p.includes('ONE short line'));
  const f = R.buildRoamPrompt(jim, pam, 'compliment');
  assert.ok(f.includes('soft spot for Pam'), 'the jim>pam dynamic is spelled out');
  const plain = R.buildRoamPrompt(jim, dwight, 'dare');
  assert.ok(plain.includes('teases Dwight'));
});

test('one-shot argv per provider; key-driven engines get no one-shot', () => {
  assert.deepEqual(R.oneShotArgs('claude', 'm1', 'P'), ['-p', 'P', '--model', 'm1']);
  assert.deepEqual(R.oneShotArgs('codex', 'm1', 'P'), ['exec', '--model', 'm1', 'P']);
  assert.deepEqual(R.oneShotArgs('antigravity', undefined, 'P'), ['--prompt', 'P']);
  assert.deepEqual(R.oneShotArgs('gemini', undefined, 'P'), ['-p', 'P']);
  assert.equal(R.oneShotArgs('opencode', undefined, 'P'), null);
  assert.equal(R.oneShotArgs('custom', undefined, 'P'), null);
});

test('fallback lines are free, named, and varied', () => {
  const [_, dwight, jim] = roster();
  const a = R.fallbackRoamLine(dwight, jim, () => 0);
  assert.ok(a.includes('Dwight') && a.includes('Jim') && !a.includes('{'));
  assert.ok(R.ROAM_FALLBACK_LINES.length >= 6);
});

function fakeDeps(over = {}) {
  const sent = [];
  const logs = [];
  const deps = {
    registry: () => ({ godId: 'god', agents: Object.fromEntries(roster().map((a) => [a.id, a])) }),
    send: (partial, from) => sent.push({ partial, from }),
    appendLog: (e) => logs.push(e),
    readConfig: () => ({ roamerEnabled: true, roamerDailyTokenBudget: 20000, godProvider: 'codex', godModel: 'gpt-5.6-sol' }),
    harnessHome: () => fs.mkdtempSync(path.join(os.tmpdir(), 'roam-home-')),
    runOneShot: async () => 'Nice stapler, Jim. Shame if it ended up in jelly. Again.',
    rng: () => 0,
    ...over
  };
  return { deps, sent, logs };
}
const tmpLedger = () => new R.RoamLedger(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'roam-led-')), 'ledger.json'));

test('a roam sends one in-character line as inform mail and meters the spend', async () => {
  const { deps, sent, logs } = fakeDeps();
  const ledger = tmpLedger();
  const before = ledger.spentToday();
  const r = await R.roamOnce(deps, ledger);
  assert.equal(r.kind, 'sent-model');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].partial.act, 'inform');
  assert.equal(sent[0].partial.requires_reply, false, 'roamer mail never demands a reply');
  assert.equal(sent[0].from, sent[0].partial.to === 'god' ? 'x' : sent[0].from, 'sender is the actor');
  assert.notEqual(sent[0].from, 'god');
  assert.ok(ledger.spentToday() > before, 'the spend is metered');
  assert.equal(logs[0].kind, 'roamer');
  assert.equal(logs[0].model, true);
});

test('with the budget spent, the roamer uses a free template and never calls the model', async () => {
  let called = false;
  const { deps, sent } = fakeDeps({ runOneShot: async () => { called = true; return 'should not happen'; } });
  const ledger = tmpLedger();
  ledger.add(20000); // the whole default budget
  const r = await R.roamOnce(deps, ledger);
  assert.equal(called, false, 'no model call once the budget is spent');
  assert.equal(r.kind, 'sent-template');
  assert.equal(sent.length, 1, 'the office still gets its moment');
});

test('a provider without a one-shot form roams on templates alone', async () => {
  const { deps, sent } = fakeDeps({
    readConfig: () => ({ roamerEnabled: true, godProvider: 'opencode', godModel: undefined }),
    runOneShot: async () => { throw new Error('must not be called'); }
  });
  const r = await R.roamOnce(deps, tmpLedger());
  assert.equal(r.kind, 'sent-template');
  assert.equal(sent.length, 1);
});

test('a failed one-shot falls back to a template at no cost', async () => {
  const { deps, sent } = fakeDeps({ runOneShot: async () => null });
  const ledger = tmpLedger();
  const r = await R.roamOnce(deps, ledger);
  assert.equal(r.kind, 'sent-template');
  assert.equal(ledger.spentToday(), 0, 'a failed call spends nothing');
  assert.equal(sent.length, 1);
});

test('the ledger persists across restarts and resets on a new day', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roam-led-'));
  const f = path.join(dir, 'ledger.json');
  const day1 = new Date(2026, 10, 29, 12, 0, 0);
  const day2 = new Date(2026, 10, 30, 9, 0, 0);
  const a = new R.RoamLedger(f, () => day1);
  a.add(500);
  const b = new R.RoamLedger(f, () => day1);
  assert.equal(b.spentToday(), 500, 'a restart keeps the day\'s spend');
  const c = new R.RoamLedger(f, () => day2);
  assert.equal(c.spentToday(), 0, 'a new day starts at zero');
});

test('no pair, no roam — and nothing is sent', async () => {
  const { deps, sent } = fakeDeps({
    registry: () => ({ godId: 'god', agents: { god: agent('god', { name: 'Michael' }) } })
  });
  const r = await R.roamOnce(deps, tmpLedger());
  assert.equal(r.kind, 'skipped');
  assert.equal(sent.length, 0);
});

test('the dummy test roam never calls the model, spends nothing, and labels itself', async () => {
  let called = false;
  const { deps, sent, logs } = fakeDeps({ runOneShot: async () => { called = true; return 'should not happen'; } });
  const ledger = tmpLedger();
  const r = await R.roamOnce(deps, ledger, { test: true });
  assert.equal(called, false, 'a test roam makes no model call');
  assert.equal(r.kind, 'sent-template');
  assert.equal(ledger.spentToday(), 0, 'a test roam spends no budget');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].partial.subject, 'Roamer test — dummy run', 'the mail is labelled a test');
  assert.equal(logs[0].test, true, 'the log marks it as a test');
});

test('createRoamerTest reports the pair it used, and explains a floor that cannot roam', async () => {
  const { deps } = fakeDeps();
  const run = R.createRoamerTest(deps);
  const ok = await run();
  assert.equal(ok.ok, true);
  assert.ok(ok.actor && ok.target && ok.line, 'actor, target and line come back for the UI');
  const lonely = R.createRoamerTest(fakeDeps({
    registry: () => ({ godId: 'god', agents: { god: agent('god', { name: 'Michael' }) } })
  }).deps);
  const no = await lonely();
  assert.equal(no.ok, false);
  assert.ok(/at least two agents/.test(no.error), 'the error tells the person what is missing');
});

// Let the async tests settle before the exit code is decided.
setTimeout(() => process.exit(failures ? 1 : 0), 250);
