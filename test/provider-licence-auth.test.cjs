'use strict';
/**
 * Licence sign-in pins for the two subscription CLIs the user runs on their
 * own accounts: Codex on a ChatGPT login and Antigravity on a Google
 * (Gemini) login. These tests pin the design that keeps those logins — not
 * API keys — as the way agents authenticate:
 *
 *   - Codex has a real login command (`codex login`, browser OAuth against
 *     ChatGPT) and a readable status (`codex login status`); every worker's
 *     per-agent CODEX_HOME links the user's own ~/.codex/auth.json in, so
 *     one sign-in serves the whole floor.
 *   - Antigravity (agy) has NO login subcommand and NO status command: it
 *     signs in on its first run by printing an accounts.google.com link,
 *     which the login watcher reads (rows joined — agy wraps the link) and
 *     the panel offers as the sign-in step. Nothing may invent an
 *     `agy login` or a fake agy status check.
 *   - Saved BYOK API keys are injected ONLY into the key-driven engines
 *     (opencode/crush/pi/qwen). A subscription CLI must never receive one:
 *     an OPENAI_API_KEY / GEMINI_API_KEY in its environment is how an agent
 *     silently leaves the user's licence for metered API billing.
 *
 * Written 2026-11-29 by Muse (Meta AI).
 */

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const ROOT = path.join(__dirname, '..');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'licence-auth-'));
function loadTs(rel, name) {
  const js = ts.transpileModule(fs.readFileSync(path.join(ROOT, rel), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  const file = path.join(out, name);
  fs.writeFileSync(file, js, 'utf8');
  return require(file);
}
const cliSetup = loadTs('src/shared/cliSetup.ts', 'cliSetup.js');
const cliLogin = loadTs('src/shared/cliLogin.ts', 'cliLogin.js');
const readiness = loadTs('src/main/cliReadiness.ts', 'cliReadiness.js');

let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`  ok  ${name}`); }
  catch (e) { failures++; console.error(`FAIL  ${name}\n      ${e.message}`); }
}

test('codex signs in with `codex login` (the ChatGPT browser flow)', () => {
  assert.deepEqual(cliSetup.providerLoginArgs('codex'), ['login']);
  assert.equal(cliSetup.loginCommandLine('codex', 'codex'), 'codex login');
});

test('antigravity has no login command — it signs in on its first run', () => {
  // Documented in cliSetup.ts/cliLogin.ts from agy 1.5.1: no `agy login`
  // exists. Pinning null so nobody "adds" one and breaks the setup flow.
  assert.equal(cliSetup.providerLoginArgs('antigravity'), null);
  assert.equal(cliSetup.loginCommandLine('agy', 'antigravity'), null);
});

test('codex sign-in state is readable; antigravity honestly has no status check', () => {
  assert.equal(readiness.hasSignInCheck('codex'), true);
  assert.equal(readiness.readSignInStatus('codex', 0, 'Logged in using ChatGPT', ''), 'signed-in');
  assert.equal(readiness.readSignInStatus('codex', 1, 'Not logged in', ''), 'signed-out');
  assert.equal(readiness.readSignInStatus('codex', 1, 'something unexpected', ''), 'unknown');
  // agy offers no status command, so the answer must stay "cannot tell"
  // rather than a guessed signed-in/signed-out.
  assert.equal(readiness.hasSignInCheck('antigravity'), false);
  assert.equal(readiness.readSignInStatus('antigravity', 0, 'anything', ''), 'unknown');
});

test('the codex login recipe reads the ChatGPT sign-in link and nothing else', () => {
  const p = cliLogin.detectLoginPrompt('codex',
    'Open this link in your browser:\nhttps://auth.openai.com/codex/device\nand enter code ABCD-EFGH\n');
  assert.ok(p, 'a prompt is read');
  assert.equal(p.kind, 'device-code');
  // A random page an agent happens to print is never a sign-in offer.
  assert.equal(cliLogin.loginLinkToOpen('codex', 'https://example.com/oauth'), null);
  assert.ok(cliLogin.loginLinkToOpen('codex', 'https://auth.openai.com/codex/device'));
});

test('the antigravity recipe joins the wrapped Google link and ignores the Terms page', () => {
  const link = 'https://accounts.google.com/o/oauth2/auth?client_id=1071005736954-abcdef.apps.googleusercontent.com&state=xyz123&code_challenge=abc';
  // agy wraps the link into ~98-column rows in the terminal (1.5.1, read
  // from a real login pty): the recipe must hand back the joined whole.
  const rows = link.match(/.{1,98}/g).join('\n');
  const p = cliLogin.detectLoginPrompt('antigravity',
    `Your browser should open automatically. If not:\n${rows}\nIf you aren't automatically redirected, paste the authorization code below:\n`);
  assert.ok(p, 'a prompt is read');
  assert.equal(p.kind, 'paste-code');
  assert.equal(p.url, link, 'the link is whole again, not cut at the first row');
  // The Terms step that follows sign-in is NOT a sign-in link (the panel
  // once sat on "Checking the code" because it read it as one).
  assert.equal(cliLogin.detectLoginPrompt('antigravity',
    'Please review the terms:\nhttps://antigravity.google/terms\n'), null);
  assert.deepEqual(cliLogin.LOGIN_HOSTS.antigravity, ['accounts.google.com', 'antigravity.google']);
  assert.ok(cliLogin.LOGIN_HOSTS.codex.includes('chatgpt.com'));
});

test('BYOK API keys are injected only into the key-driven engines, never into subscription CLIs', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/core/spawnAgent.ts'), 'utf8');
  const gate = /provider === 'opencode' \|\| provider === 'crush' \|\| provider === 'pi' \|\| provider === 'qwen'/;
  assert.ok(gate.test(src), 'the key-injection gate names exactly opencode/crush/pi/qwen');
  const block = src.slice(src.search(gate), src.search(gate) + 4000);
  assert.ok(block.includes('BACKEND_KEY_ENV'), 'the gated block is the key injection');
  assert.ok(!/provider === '(codex|antigravity|claude|gemini)'/.test(block.slice(0, 200)),
    'no subscription CLI joins the gate');
});

test("codex workers share the user's own ChatGPT login (auth.json is linked in)", () => {
  const hive = fs.readFileSync(path.join(ROOT, 'src/main/hive.ts'), 'utf8');
  const start = hive.indexOf('private installCodexHooks');
  assert.ok(start > 0, 'installCodexHooks exists');
  const body = hive.slice(start, start + 6000);
  assert.ok(/join\(userHome, 'auth\.json'\)/.test(body), "the user's auth.json is the source");
  assert.ok(/symlinkSync\(authSrc, authDest\)/.test(body), 'it is linked into the per-agent CODEX_HOME');
});

test('claude agents share the editor\'s login store — no per-agent config dir', () => {
  // The Claude Code VS Code extension and the CLI read the same store:
  // the operator's CLAUDE_CONFIG_DIR when they set one, else ~/.claude.
  // The app must never point an agent at a private config dir, or the
  // sign-in done in the editor would be invisible to agents (the user's
  // "separate authentication may not be allowed" concern).
  const ptyEnv = fs.readFileSync(path.join(ROOT, 'src/main/ptyEnv.ts'), 'utf8');
  assert.ok(/CLAUDE_CONFIG_KEEP[\s\S]{0,200}'CLAUDE_CONFIG_DIR'/.test(ptyEnv),
    'the operator\'s CLAUDE_CONFIG_DIR is kept, not stripped');
  const hive = fs.readFileSync(path.join(ROOT, 'src/main/hive.ts'), 'utf8');
  assert.ok(!hive.includes('CLAUDE_CONFIG_DIR'), 'hive.ts never touches CLAUDE_CONFIG_DIR');
  const spawn = fs.readFileSync(path.join(ROOT, 'src/core/spawnAgent.ts'), 'utf8');
  assert.ok(/join\(homedir\(\), '\.claude'\)/.test(spawn), 'the default config dir is the real ~/.claude');
  assert.ok(!/env\.CLAUDE_CONFIG_DIR\s*=/.test(spawn), 'no spawn assigns a config dir');
});

test('antigravity and gemini agents run in the user\'s real home — auth is never isolated', () => {
  // Per-agent env homes exist for Codex (with the login linked in), Pi and
  // OpenCode config, and for Gemini's hook SETTINGS file only. Antigravity
  // gets no home override at all: it reads the login its own first run (or
  // the Antigravity editor) established under the real ~/.gemini.
  const hive = fs.readFileSync(path.join(ROOT, 'src/main/hive.ts'), 'utf8');
  assert.ok(/env\.GEMINI_CLI_SYSTEM_SETTINGS_PATH = this\.installGeminiHooks/.test(hive),
    'gemini isolation is the settings path, not a home');
  assert.ok(!/env\.GEMINI_CLI_HOME\s*=/.test(hive), 'GEMINI_CLI_HOME is never overridden');
  assert.ok(!/env\.HOME\s*=/.test(hive), 'HOME is never overridden');
  const spawn = fs.readFileSync(path.join(ROOT, 'src/core/spawnAgent.ts'), 'utf8');
  assert.ok(!/env\.HOME\s*=/.test(spawn), 'the shared spawn path never overrides HOME either');
  // Agy's hooks go into the real ~/.gemini (shared with the CLI/editor).
  const agyStart = hive.indexOf('private installAgyHooks');
  assert.ok(agyStart > 0 && /join\(homedir\(\), '\.gemini'\)/.test(hive.slice(agyStart, agyStart + 3000)),
    'agy hooks are installed under the real ~/.gemini');
});

test('codex one-shot runs (the roamer and print paths) use `codex exec`', () => {
  assert.equal(cliSetup.isPrintModeRun('codex', ['exec', 'hello']), true);
  assert.equal(cliSetup.isPrintModeRun('codex', ['--model', 'gpt-5.6-sol']), false);
  assert.equal(cliSetup.isPrintModeRun('antigravity', ['--prompt', 'hello']), true);
});

process.exit(failures ? 1 : 0);
