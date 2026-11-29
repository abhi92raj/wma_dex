/**
 * The Roamer — an office jester beat (2026-11-29, Muse (Meta AI)).
 *
 * The user's ask: agents who are not doing much should occasionally goof
 * around — wander over to a coworker and do something funny that fits who
 * they are and how they feel about that coworker — so the office is not
 * totally predictable. The roamer is that beat:
 *
 *   - Every so often (a RANDOM gap between 45 minutes and 4 hours, so no
 *     one can set a watch by it) it picks one IDLE agent — the actor — and
 *     one other agent — the target — at random.
 *   - It asks the SUPERVISOR's (Michael's / the god agent's) own provider
 *     and model for ONE short line, in the actor's character, aimed at the
 *     target: a tease, a compliment, a dare, a rumour, a fortune. The ask
 *     is a single one-shot print run (`claude -p`, `codex exec`,
 *     `agy --prompt`, `gemini -p`) — no session, no tools, no work.
 *   - The line is delivered as ordinary hive mail from the actor to the
 *     target (act 'inform', never requires a reply), so it shows up in the
 *     target's inbox like any office moment.
 *
 * The credits rule (the user's words: the bot "can use the credits from
 * the main supervisor but should limit the usage and only send a small
 * token request throughout the day"): every one-shot is metered against
 * a DAILY TOKEN BUDGET (Settings → Roamer bot; default 20,000 tokens,
 * estimated at ~4 chars/token over prompt + reply) persisted in
 * <harnessHome>/hive/roamer-ledger.json. When the day's budget is spent —
 * or the god's CLI cannot run, or its provider has no one-shot form — the
 * roamer falls back to a zero-cost template line in the actor's name, so
 * the office stays lively and the budget is a hard ceiling, not a target.
 *
 * Off by default (config.roamerEnabled). Started by startOffice for both
 * the desktop app and the web server; reads the config fresh on every
 * beat, so toggling it in Settings needs no restart.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AgentProvider } from '../shared/agentProvider';

export const ROAM_MIN_GAP_MS = 45 * 60_000;
export const ROAM_MAX_GAP_MS = 240 * 60_000;
/** While disabled, re-check the config this often so enabling just works. */
export const ROAM_DISABLED_RECHECK_MS = 15 * 60_000;
export const ROAM_DEFAULT_BUDGET = 20_000;
export const ROAM_BUDGET_MIN = 1_000;
export const ROAM_BUDGET_MAX = 200_000;
export const ROAM_ONE_SHOT_TIMEOUT_MS = 60_000;
/** Reply allowance in the pre-flight estimate, on top of the prompt. */
const ROAM_REPLY_ALLOWANCE_TOKENS = 120;

export interface RoamAgent {
  id: string;
  name: string;
  character?: string;
  role?: string;
  status: string;
  archived?: boolean;
  stopped?: boolean;
  sleeping?: boolean;
  onHold?: boolean;
  isAssistant?: boolean;
}

export interface RoamPair { actor: RoamAgent; target: RoamAgent; }

type Rng = () => number;

export function clampRoamBudget(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : ROAM_DEFAULT_BUDGET;
  return Math.min(ROAM_BUDGET_MAX, Math.max(ROAM_BUDGET_MIN, n));
}

export function nextRoamGapMs(rng: Rng = Math.random): number {
  return Math.floor(ROAM_MIN_GAP_MS + rng() * (ROAM_MAX_GAP_MS - ROAM_MIN_GAP_MS));
}

/** The one eligibility rule, shared by both picks: a real, present agent. */
function eligible(a: RoamAgent, godId: string | null): boolean {
  return a.id !== godId && !a.archived && !a.stopped && !a.isAssistant;
}

/**
 * Pick the pair for one roam. The actor must be IDLE ("agents who are not
 * doing much") and available; the target is any other present agent —
 * busy targets simply read the mail when their turn ends. Null when the
 * office cannot field a pair.
 */
export function pickRoamPair(agents: readonly RoamAgent[], godId: string | null, rng: Rng = Math.random): RoamPair | null {
  const actors = agents.filter((a) => eligible(a, godId) && a.status === 'idle' && !a.sleeping && !a.onHold);
  if (actors.length === 0) return null;
  const actor = actors[Math.floor(rng() * actors.length)];
  const targets = agents.filter((a) => eligible(a, godId) && a.id !== actor.id);
  if (targets.length === 0) return null;
  const target = targets[Math.floor(rng() * targets.length)];
  return { actor, target };
}

export const ROAM_KINDS = ['tease', 'compliment', 'dare', 'rumour', 'fortune', 'prank'] as const;
export type RoamKind = (typeof ROAM_KINDS)[number];

export function pickRoamKind(rng: Rng = Math.random): RoamKind {
  return ROAM_KINDS[Math.floor(rng() * ROAM_KINDS.length)];
}

/**
 * The headline dynamics between cast members, keyed `actor>target` on the
 * cast character (the full attitude table lives in the renderer's
 * scene/office/relationships.ts; these are the pairs a one-line prompt
 * most needs spelled out, since the god model writes the actor's voice).
 */
export const ROAM_DYNAMICS: Record<string, string> = {
  'dwight>jim': 'Dwight despises Jim and is certain Jim is behind every office prank',
  'dwight>michael': 'Dwight idolises Michael and flatters him shamelessly',
  'jim>dwight': 'Jim teases Dwight constantly, but fondly',
  'jim>pam': 'Jim has a soft spot for Pam and flirts with her lightly',
  'pam>jim': 'Pam returns Jim\'s flirting with dry, warm wit',
  'michael>toby': 'Michael despises Toby for absolutely no good reason',
  'andy>michael': 'Andy flatters Michael at every chance to get ahead',
  'kelly>ryan': 'Kelly has a huge crush on Ryan and drops hints',
  'angela>oscar': 'Angela corrects Oscar, primly and often',
  'stanley>michael': 'Stanley ignores Michael and just wants to be left alone'
};

export function roamDynamic(actor: RoamAgent, target: RoamAgent): string | null {
  if (!actor.character || !target.character) return null;
  return ROAM_DYNAMICS[`${actor.character}>${target.character}`] ?? null;
}

const KIND_ASK: Record<RoamKind, string> = {
  tease: 'tease them about something harmless and specific',
  compliment: 'give them a compliment that is slightly backhanded in a funny way',
  dare: 'dare them to do something tiny and silly around the office',
  rumour: 'pass on a completely harmless, obviously made-up office rumour involving them',
  fortune: 'deliver a dramatic, meaningless fortune about their afternoon',
  prank: 'announce a tiny, harmless prank you have supposedly just pulled on them'
};

/** The one-shot prompt. One line back, in character, no work, no tools. */
export function buildRoamPrompt(actor: RoamAgent, target: RoamAgent, kind: RoamKind): string {
  const who = actor.character
    ? `${actor.name} (playing the office character ${actor.character}${actor.role ? `, ${actor.role}` : ''})`
    : `${actor.name}${actor.role ? ` (${actor.role})` : ''}`;
  const dynamic = roamDynamic(actor, target);
  return [
    `You are ${who}, an agent in a playful virtual office. This is not work.`,
    `In ONE short line (at most 240 characters), in character, ${KIND_ASK[kind]} — your coworker ${target.name}.`,
    ...(dynamic ? [`Your dynamic: ${dynamic}.`] : []),
    'Output only the line itself. No quotes, no preamble, no tools, no tasks.'
  ].join('\n');
}

/**
 * The one-shot argv for a provider's print mode, or null when the provider
 * has none the roamer may use (the caller falls back to a template line).
 * Mirrors shared/cliSetup.ts isPrintModeRun: codex prints via `exec`,
 * antigravity via `--prompt`, claude/gemini via `-p`.
 */
export function oneShotArgs(provider: AgentProvider | string, model: string | undefined, prompt: string): string[] | null {
  const m = model ? ['--model', model] : [];
  switch (provider) {
    case 'claude': return ['-p', prompt, ...m];
    case 'codex': return ['exec', ...m, prompt];
    case 'antigravity': return [...m, '--prompt', prompt];
    case 'gemini': return ['-p', prompt, ...m];
    default: return null;
  }
}

/** The default binary per provider, for the one-shot run. */
export const ROAM_BINARIES: Partial<Record<string, string>> = {
  claude: 'claude', codex: 'codex', antigravity: 'agy', gemini: 'gemini'
};

/** ~4 chars per token — the same rough meter the budget is explained with. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Zero-cost lines for when the budget is spent or the CLI cannot run. */
export const ROAM_FALLBACK_LINES: readonly string[] = [
  '{actor} wanders past {target}\'s desk, nods solemnly, and says: "Big day today. Huge. No reason."',
  '{actor} leaves a sticky note on {target}\'s monitor: "You dropped your crown. — management (not management)"',
  '{actor} announces to {target}, apropos of nothing: "Statistically, one of us is the office cryptid. It\'s not me."',
  '{actor} challenges {target} to a staring contest across the room. It begins immediately. Neither blinks first.',
  '{actor} informs {target} that the break-room plant has been promoted above both of them. Effective yesterday.',
  '{actor} asks {target} to keep an eye out: "If anyone asks, I was being productive the whole time."',
  '{actor} delivers {target}\'s fortune: "A meeting that could have been an email will find you. Bring snacks."',
  '{actor} tells {target} the rumour going around: apparently the printer respects {target} now. Nobody knows why.'
];

export function fallbackRoamLine(actor: RoamAgent, target: RoamAgent, rng: Rng = Math.random): string {
  const line = ROAM_FALLBACK_LINES[Math.floor(rng() * ROAM_FALLBACK_LINES.length)];
  return line.replaceAll('{actor}', actor.name).replaceAll('{target}', target.name);
}

/** The day's spend, persisted so a restart cannot reset the budget. */
export class RoamLedger {
  private day = '';
  private spent = 0;

  constructor(private readonly file: string, private readonly now: () => Date = () => new Date()) {
    this.load();
  }

  private dayKey(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private load(): void {
    this.day = this.dayKey(this.now());
    try {
      const j = JSON.parse(readFileSync(this.file, 'utf8')) as { day?: string; spent?: number };
      if (j.day === this.day && typeof j.spent === 'number' && j.spent >= 0) this.spent = Math.floor(j.spent);
    } catch { /* no ledger yet — a fresh day at zero */ }
  }

  private roll(): void {
    const today = this.dayKey(this.now());
    if (today !== this.day) { this.day = today; this.spent = 0; }
  }

  spentToday(): number { this.roll(); return this.spent; }

  add(tokens: number): void {
    this.roll();
    if (tokens > 0) this.spent += Math.floor(tokens);
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify({ day: this.day, spent: this.spent }), 'utf8');
    } catch { /* best-effort: an unwritable ledger never blocks the office */ }
  }
}

/** Run one one-shot print command and return its trimmed words, or null. */
export function runRoamOneShot(
  bin: string,
  args: string[],
  cwd: string,
  timeoutMs: number = ROAM_ONE_SHOT_TIMEOUT_MS
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: string | null) => { if (!settled) { settled = true; resolve(v); } };
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(bin, args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch { done(null); return; }
    let out = '';
    const cap = 64 * 1024;
    child.stdout?.on('data', (d: Buffer) => { if (out.length < cap) out += d.toString('utf8'); });
    child.stderr?.on('data', () => { /* the words are on stdout or nowhere */ });
    const timer = setTimeout(() => {
      if (child.pid) { try { process.kill(child.pid, 'SIGKILL'); } catch { /* already gone */ } }
      done(null);
    }, timeoutMs);
    child.on('error', () => { clearTimeout(timer); done(null); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) { done(null); return; }
      const line = out.trim().replace(/\s*\n\s*/g, ' ').slice(0, 400);
      done(line.length > 0 ? line : null);
    });
  });
}

export interface RoamerDeps {
  registry: () => { godId: string | null; agents: Record<string, RoamAgent> };
  send: (partial: { to: string; act: 'inform'; subject: string; body: string; requires_reply: boolean }, from: string) => void;
  appendLog: (entry: Record<string, unknown>) => void;
  readConfig: () => { roamerEnabled?: boolean; roamerDailyTokenBudget?: number; godProvider?: string; godModel?: string };
  harnessHome: () => string | null;
  /** Test seams; production uses the real runner and Math.random. */
  runOneShot?: typeof runRoamOneShot;
  rng?: Rng;
}

export interface RoamOnceResult {
  kind: 'sent-model' | 'sent-template' | 'skipped';
  reason?: string;
  actor?: RoamAgent;
  target?: RoamAgent;
  line?: string;
}

/**
 * One beat of the roamer. Exported for tests; startRoamer drives it.
 *
 * With `opts.test` set this is the DUMMY roam behind Settings' "Test bot"
 * button: it runs the full path (pair picking, delivery, logging) but
 * never calls the model and never spends budget — the line is always a
 * zero-cost template, and the mail is labelled a test — so a person can
 * watch a roam happen on demand instead of waiting for the random beat.
 */
export async function roamOnce(deps: RoamerDeps, ledger: RoamLedger, opts: { test?: boolean } = {}): Promise<RoamOnceResult> {
  const rng = deps.rng ?? Math.random;
  const cfg = deps.readConfig();
  const budget = clampRoamBudget(cfg.roamerDailyTokenBudget);
  const reg = deps.registry();
  const pair = pickRoamPair(Object.values(reg.agents), reg.godId, rng);
  if (!pair) return { kind: 'skipped', reason: 'no-pair' };
  const kind = pickRoamKind(rng);
  const prompt = buildRoamPrompt(pair.actor, pair.target, kind);
  const est = estimateTokens(prompt) + ROAM_REPLY_ALLOWANCE_TOKENS;

  let line: string | null = null;
  let cost = 0;
  const provider = cfg.godProvider ?? '';
  const args = oneShotArgs(provider, cfg.godModel, prompt);
  const bin = ROAM_BINARIES[provider];
  if (!opts.test && args && bin && ledger.spentToday() + est <= budget) {
    const home = deps.harnessHome();
    const reply = await (deps.runOneShot ?? runRoamOneShot)(bin, args, home ?? process.cwd());
    if (reply) {
      line = reply;
      cost = estimateTokens(prompt) + estimateTokens(reply);
      ledger.add(cost);
    }
  }
  const fromModel = line !== null;
  if (!line) line = fallbackRoamLine(pair.actor, pair.target, rng);
  deps.send(
    {
      to: pair.target.id,
      act: 'inform',
      subject: opts.test ? 'Roamer test — dummy run' : 'A moment in the office',
      body: line,
      requires_reply: false
    },
    pair.actor.id
  );
  deps.appendLog({ kind: 'roamer', from: pair.actor.id, to: pair.target.id, roam: kind, model: fromModel, cost, ...(opts.test ? { test: true } : {}) });
  return { kind: fromModel ? 'sent-model' : 'sent-template', actor: pair.actor, target: pair.target, line };
}

export interface RoamerTestResult {
  ok: boolean;
  actor?: string;
  target?: string;
  line?: string;
  error?: string;
}

/** The Settings "Test bot" action: one immediate dummy roam (see roamOnce). */
export function createRoamerTest(deps: RoamerDeps): () => Promise<RoamerTestResult> {
  return async () => {
    try {
      const home = deps.harnessHome();
      const ledger = new RoamLedger(join(home ?? process.cwd(), 'hive', 'roamer-ledger.json'));
      const r = await roamOnce(deps, ledger, { test: true });
      if (r.kind === 'skipped' || !r.actor || !r.target) {
        return { ok: false, error: 'The roamer needs at least two agents on the floor, with one of them idle. Start another agent and try again.' };
      }
      return { ok: true, actor: r.actor.name, target: r.target.name, line: r.line };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'The test roam failed.' };
    }
  };
}

/** Start the beat. Returns a stop function; safe to call once per boot. */
export function startRoamer(deps: RoamerDeps): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ledger: RoamLedger | null = null;

  const schedule = (ms: number) => {
    if (stopped) return;
    timer = setTimeout(() => { void beat(); }, ms);
    (timer as { unref?: () => void }).unref?.();
  };

  const beat = async () => {
    if (stopped) return;
    let cfg: RoamerDeps['readConfig'] extends () => infer C ? C : never;
    try { cfg = deps.readConfig(); } catch { schedule(ROAM_DISABLED_RECHECK_MS); return; }
    if (!cfg.roamerEnabled) { schedule(ROAM_DISABLED_RECHECK_MS); return; }
    try {
      if (!ledger) {
        const home = deps.harnessHome();
        if (!home) { schedule(nextRoamGapMs(deps.rng)); return; }
        ledger = new RoamLedger(join(home, 'hive', 'roamer-ledger.json'));
      }
      await roamOnce(deps, ledger);
    } catch { /* a failed roam is just a quiet office for a while */ }
    schedule(nextRoamGapMs(deps.rng));
  };

  schedule(nextRoamGapMs(deps.rng));
  return () => { stopped = true; if (timer) clearTimeout(timer); };
}
