'use strict';

/**
 * The agent-facing text the hive injects has to be runnable BY THE AGENT, on the
 * platform the agent is running on. Two habits were silently Windows-only breakage:
 *
 *  - POSIX `$VAR` references (`"$HIVE_NODE" "$KG_CLI" search …`, the Slack reply
 *    command). Under cmd.exe `$FOO` expands to nothing and under PowerShell to an
 *    undefined variable, so those instructions were dead on every Windows floor.
 *  - String-concatenated separators (`${dir}/inbox/`), which told a Windows agent
 *    to read `C:\Users\x\hive\agents\god-1/inbox/`.
 *
 * And the prompt itself must survive the spawn: it is passed on argv, is multi-line
 * and paren/quote-heavy, and on Windows now rides node-pty's CRT escaping rather
 * than cmd.exe's parser (see win-cmd-shim.test.cjs for that half).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { HiveManager } = loadTs('src/main/hive.ts');
const { argsToCommandLine } = require('node-pty/lib/windowsPtyAgent.js');

const KG_CLI = path.join('/Applications', 'Munder Difflin.app', 'Contents', 'Resources', 'kg.cjs');

async function floor(t, opts = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'md-winprompt-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const hive = new HiveManager(() => home);
  const inj = await hive.ensureAgent(
    { id: 'god-1', name: 'Michael', provider: opts.provider ?? 'claude', cwd: home, isGod: true },
    { semanticMemory: true, knowledgeGraph: true, kgCliPath: KG_CLI, ...(opts.injectOpts ?? {}) }
  );
  return { home, hive, inj, dir: path.join(home, 'hive', 'agents', 'god-1'), root: path.join(home, 'hive') };
}

/** The injected system prompt, whichever flag this provider carries it on. */
function promptOf(inj) {
  const i = inj.args.findIndex((a) => a === '--append-system-prompt' || a === '--prompt');
  assert.ok(i >= 0, 'the hive protocol must be on argv');
  return inj.args[i + 1];
}

test('no POSIX shell variables survive into agent-facing text', async (t) => {
  const { inj } = await floor(t);
  const prompt = promptOf(inj);
  for (const dead of ['$HIVE_NODE', '$KG_CLI', '$KG_ROOT', '$MEMPALACE_PALACE_PATH']) {
    assert.ok(!prompt.includes(dead), `${dead} expands to nothing under cmd.exe/PowerShell`);
  }
});

test('the knowledge-graph command carries absolute paths, not variables', async (t) => {
  const { inj, hive } = await floor(t);
  const prompt = promptOf(inj);
  assert.ok(prompt.includes(`"${hive.nodeCommand()}" "${KG_CLI}" search`), 'runnable as written');
  assert.ok(path.isAbsolute(hive.nodeCommand()), 'the bundled-node launcher is baked absolute');
});

test('the KG line degrades to the env-var spelling when no path is supplied', async (t) => {
  // Never emit a broken command: with no resolved CLI path we fall back to the
  // old spelling rather than interpolating `undefined` into the instruction.
  const { inj } = await floor(t, { injectOpts: { kgCliPath: undefined } });
  const prompt = promptOf(inj);
  assert.ok(!prompt.includes('undefined'));
  assert.ok(prompt.includes(process.platform === 'win32' ? '%KG_CLI%' : '$KG_CLI'));
});

test('protocol paths use native separators the agent can actually use', async (t) => {
  const { inj, dir, root } = await floor(t);
  const prompt = promptOf(inj);
  // 0.5.6 protocol rewrite: the prompt no longer spells the inbox, its
  // .done folder or the agent's own memory.md as absolute paths — the
  // wake prints the mail and the app files it (wakeFiling), and memory.md
  // is named relative to the agent folder the prompt does give. The paths
  // it DOES give absolutely must still be native-joined. Updated
  // 2026-11-29 by Muse (Meta AI).
  for (const p of [
    dir,
    root,
    path.join(dir, 'outbox'),
    path.join(root, 'PROTOCOL.md'),
    path.join(root, 'fleet.json'),
    path.join(root, 'registry.json'),
    path.join(root, 'memory-index.md')
  ]) {
    assert.ok(prompt.includes(p), `missing native-separator path: ${p}`);
  }
  // The old form concatenated literal `/` onto a native dir, which on win32 read
  // `C:\…\god-1/inbox/`. Pin the exact old spellings so a regression fails HERE,
  // on macOS, where this code is actually written — they differ from the new text
  // on POSIX too (the trailing slash is gone).
  for (const old of ['/inbox/ (messages', '/inbox/.done/.', '/outbox/ (schema']) {
    assert.ok(!prompt.includes(old), `old mixed-separator form leaked back in: ${old}`);
  }
  if (path.sep === '\\') {
    assert.ok(!prompt.includes(`${dir}/`), 'mixed-separator path leaked back in');
    assert.ok(!prompt.includes(`${root}/`), 'mixed-separator path leaked back in');
  }
});

test('the wake names an unprinted file with the separator of its inbox path', async (t) => {
  // The Stop-hook drain this test pinned is gone: since 0.5.6 the app
  // files wake-printed mail itself at turn end (main/wakeFiling.ts) and
  // HiveManager.drainForStop no longer exists. The agent-facing file path
  // that remains is the one the WAKE gives for a body too long to print,
  // and it must follow the separator of the inbox path it was handed —
  // backslashes for a Windows inbox, slashes for a POSIX one, never a
  // string-concatenated mix. Updated 2026-11-29 by Muse (Meta AI).
  const { buildInboxWake } = loadTs('src/shared/hiveNudge.ts');
  const long = { id: 'msg-long', from: 'god', act: 'inform', subject: 'big', body: 'x'.repeat(5000) };
  const win = buildInboxWake([long], 'C:\\hive\\agents\\god-1\\inbox');
  assert.ok(win.text.includes('C:\\hive\\agents\\god-1\\inbox\\msg-long.json'), 'windows inbox path joined with backslashes');
  assert.ok(!win.text.includes('inbox/msg-long.json'), 'no forward-slash join on a windows path');
  const posix = buildInboxWake([long], '/hive/agents/god-1/inbox');
  assert.ok(posix.text.includes('/hive/agents/god-1/inbox/msg-long.json'), 'posix inbox path joined with slashes');
});

test('the injected prompt survives the Windows ARRAY argv path byte for byte', async (t) => {
  const { inj } = await floor(t);
  const prompt = promptOf(inj);
  // Sanity: this really is the hostile shape (cmd.exe truncates at the first
  // newline and reads the parens as block delimiters).
  assert.ok(prompt.split('\n').length > 5, 'multi-line');
  assert.ok(prompt.includes('(') && prompt.includes('"'), 'paren- and quote-bearing');

  const node = 'C:\\Program Files\\nodejs\\node.exe';
  const script = 'C:\\Users\\Tester\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode.js';
  const line = argsToCommandLine(node, [script, '--prompt', prompt]);
  // Newlines ride through CreateProcess as literal characters inside one quoted
  // CRT argument; nothing is truncated and nothing needs a shell.
  assert.ok(line.includes('\n'));
  assert.ok(line.includes('HIVE PROTOCOL'));
  const quotedArg = line.slice(line.indexOf('--prompt') + '--prompt '.length);
  assert.equal(
    quotedArg.slice(1, -1).replace(/\\"/g, '"'),
    prompt,
    'the child CRT un-escapes back to exactly the prompt we injected'
  );
});

test('the OpenCode plugin lands in BOTH plugin/ and plugins/', async (t) => {
  // Which directory the installed OpenCode scans is version-dependent and the
  // bridge is LIVE-UNVERIFIED; writing both is cheap and removes the coin flip.
  const { dir } = await floor(t, { provider: 'opencode' });
  for (const name of ['plugin', 'plugins']) {
    const p = path.join(dir, '.opencode', name, 'hive-bridge.js');
    assert.ok(fs.existsSync(p), `missing ${p}`);
    assert.ok(fs.readFileSync(p, 'utf8').includes('HIVE_SOCK'), 'must be the real bridge');
  }
});

test('OpenCode carries the protocol on --prompt, so the argv fix is what delivers it', async (t) => {
  const { inj } = await floor(t, { provider: 'opencode' });
  assert.ok(inj.args.includes('--prompt'));
  assert.ok(promptOf(inj).includes('HIVE PROTOCOL'));
});
