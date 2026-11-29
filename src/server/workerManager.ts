/** Server-side controller for local hive spawn-request files.
 *
 * Slack and inbound channel work remains on the desktop-only path. This port
 * handles the ordinary god/agent queues and keeps the same spend, concurrency,
 * idle-reap, and done-message rules without importing Electron state.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { TEMP_ID_PREFIX } from '../shared/tempAgent';
import { cloneableIdsOf, resolveMaxTempsPerAgent } from '../shared/responder';
import { buildWorkerLaunch, cloneEngine, savedCardOf } from '../main/workerLaunch';
import { isSafeCommandName } from '../main/shellEnv';
import { expandTilde } from '../main/fs';
import { defaultHiveProjectFolder, inHiveProjects, makeHiveProjectFolder } from '../core/hiveProjects';
import { getBranch, isRepo } from '../main/git';
import { modelFromArgs, effortFromArgs, spawnedCard } from '../shared/spawnedCard';
import { inferAgentProvider } from '../shared/agentProvider';
import type { AgentSpawnOptions } from '../core/spawnAgent';
import type { AgentProvider } from '../shared/agentProvider';
import type { HiveManager } from '../main/hive';
import type { PtyManager } from '../main/pty';
import type { HarnessConfig } from '../main/config';
import type { ServerAgentSpawner } from './agentSpawn';

const GOD = 'god';
const TICK_MS = 1_500;
const isDirectory = (path: string): boolean => { try { return statSync(path).isDirectory(); } catch { return false; } };

interface SpawnRequest {
  id?: string;
  cloneOf?: string;
  objective?: string;
  command?: string;
  provider?: AgentProvider;
  model?: string;
  cwd?: string;
  name?: string;
  isolate?: boolean;
  tokenCap?: number;
}

interface LiveWorker {
  workerId: string;
  reqId: string;
  name: string;
  job: string;
  from: string;
  cloneOf: string | null;
  baseBranch: string;
  spawnedAt: number;
  tokenCap?: number;
  model?: string;
  effort?: string;
  ownedFolder?: string;
  releasing?: boolean;
}

interface PreservedWorktree { workerId: string; wtPath: string; baseBranch: string; preservedAt: number }

export interface ServerWorkerManager {
  start(): void;
  stop(): void;
  list(): { live: Array<Record<string, unknown>>; preserved: PreservedWorktree[]; maxWorkers: number };
  stopWorker(workerId: string): { ok: boolean; error?: string };
}

export function createServerWorkerManager(deps: {
  hive: HiveManager;
  ptyManager: PtyManager;
  getSpawner(): ServerAgentSpawner | null;
  readConfig(): HarnessConfig;
  readRoster(): unknown;
  agentUsage(id: string): { input: number; output: number; cacheRead: number; cacheCreation: number } | null;
  broadcast(channel: string, payload: unknown): void;
}): ServerWorkerManager {
  const live = new Map<string, LiveWorker>();
  const preserved = new Map<string, PreservedWorktree>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let runningTick = false;

  const requestDirs = (): Array<{ dir: string; from: string }> => {
    const root = deps.hive.root();
    if (!root) return [];
    const out = [{ dir: join(root, 'spawn-requests'), from: deps.hive.registry().godId ?? GOD }];
    for (const id of cloneableIdsOf(Object.values(deps.hive.registry().agents))) {
      out.push({ dir: join(root, 'agents', id, 'spawn-requests'), from: id });
    }
    return out;
  };

  const archive = (file: string, folder: '.done' | '.failed', as = basename(file)): void => {
    try {
      const target = join(dirname(file), folder);
      mkdirSync(target, { recursive: true });
      const destination = join(target, as);
      renameSync(file, existsSync(destination) ? join(target, `${Date.now()}-${basename(file)}`) : destination);
    } catch (e) {
      console.error('[worker] could not archive request:', file, e);
    }
  };

  const notify = (to: string, subject: string, body: string): void => {
    try { deps.hive.send({ to, act: 'inform', subject, body }, 'scheduler'); }
    catch (e) { console.warn('[worker] requester notification failed:', String(e)); }
  };

  const idFor = (request: SpawnRequest, file: string): string =>
    (typeof request.id === 'string' && request.id.trim() ? request.id.trim() : basename(file).replace(/\.json$/i, ''))
      .replace(/[^A-Za-z0-9._-]/g, '-');

  const filed = (reqId: string): boolean => {
    const root = deps.hive.root();
    if (!root) return false;
    const paths = [join(root, 'spawn-requests'), ...Object.keys(deps.hive.registry().agents).map((id) => join(root, 'agents', id, 'spawn-requests'))];
    return paths.some((dir) => ['.done', '.failed'].some((sub) => existsSync(join(dir, sub, `${reqId}.json`))))
      || !!deps.hive.registry().agents[`${TEMP_ID_PREFIX}${reqId}`];
  };

  const workerDone = (worker: LiveWorker): { body: string; at: number } | null => {
    const root = deps.hive.root();
    if (!root) return null;
    let found: { body: string; at: number } | null = null;
    const base = join(root, 'agents', worker.workerId, 'outbox');
    for (const dir of [base, join(base, '.sent')]) {
      let files: string[];
      try { files = readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { continue; }
      for (const name of files) {
        const path = join(dir, name);
        try {
          const msg = JSON.parse(readFileSync(path, 'utf8')) as { act?: string; created_at?: string; body?: unknown; subject?: unknown };
          if (msg.act !== 'done') continue;
          let at = Date.parse(msg.created_at ?? '');
          if (!Number.isFinite(at)) at = statSync(path).mtimeMs;
          if (at <= worker.spawnedAt || !Number.isFinite(at) || (found && at <= found.at)) continue;
          found = { at, body: typeof msg.body === 'string' && msg.body.trim() ? msg.body : String(msg.subject ?? '') };
        } catch { /* partial/outdated message */ }
      }
    }
    return found;
  };

  const tokenUsage = (id: string): number => {
    const s = deps.agentUsage(id);
    return s ? s.input + s.output + s.cacheRead + s.cacheCreation : 0;
  };

  const finish = (worker: LiveWorker, result: 'done' | 'idle' | 'token-cap' | 'stopped' | 'interrupted', detail = ''): void => {
    if (worker.releasing) return;
    worker.releasing = true;
    const spawner = deps.getSpawner();
    const wtPath = spawner?.worktreePaths.get(worker.workerId) ?? worker.ownedFolder;
    try { deps.ptyManager.kill(worker.workerId); } catch { /* terminal may have exited */ }
    spawner?.teardown(worker.workerId);
    deps.hive.setArchived(worker.workerId, true);
    deps.broadcast('hive:agentArchived', { id: worker.workerId });
    if (wtPath) preserved.set(worker.workerId, { workerId: worker.workerId, wtPath, baseBranch: worker.baseBranch, preservedAt: Date.now() });
    live.delete(worker.workerId);
    if (result !== 'done') {
      notify(worker.from, `[worker ${result}] ${worker.workerId}`, `Worker ${worker.name} was stopped (${detail || result}). Its worktree is preserved${wtPath ? ` at ${wtPath}` : ''}.`);
    }
  };

  const runRequest = async (file: string, from: string): Promise<void> => {
    let request: SpawnRequest;
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('request must be a JSON object');
      request = parsed as SpawnRequest;
    } catch (e) {
      notify(from, '[worker spawn rejected] invalid request', `Could not read ${basename(file)}: ${String(e)}`);
      archive(file, '.failed');
      return;
    }
    const reqId = idFor(request, file);
    const workerId = `${TEMP_ID_PREFIX}${reqId}`;
    const objective = typeof request.objective === 'string' ? request.objective.trim() : '';
    const fail = (reason: string): void => {
      notify(from, `[worker spawn rejected] ${reason}`, `Request ${basename(file)} was not started: ${reason}.`);
      archive(file, '.failed', `${reqId}.json`);
    };
    if (!objective) { fail('missing objective'); return; }
    if (!reqId || reqId === TEMP_ID_PREFIX) { fail('invalid request id'); return; }
    if (live.has(workerId) || filed(reqId)) {
      fail(`request id already used: ${reqId}`);
      return;
    }

    const registry = deps.hive.registry();
    const clone = request.cloneOf
      ? Object.values(registry.agents).find((a) => a.id === request.cloneOf && cloneableIdsOf(Object.values(registry.agents)).includes(a.id)) ?? null
      : null;
    if (request.cloneOf && !clone) { fail('cloneOf must name an active, lasting agent'); return; }
    const card = clone ? savedCardOf(deps.readRoster() as Parameters<typeof savedCardOf>[0], clone.id) : null;
    const sourceCwd = clone?.cwd && isDirectory(clone.cwd) ? clone.cwd : undefined;
    if (clone && !sourceCwd) { fail(`clone source working folder is missing: ${clone.cwd || '(unset)'}`); return; }
    const requestedCwd = typeof request.cwd === 'string' && request.cwd.trim() ? expandTilde(request.cwd.trim()) : undefined;
    const cfg = deps.readConfig();
    if (requestedCwd && !isAbsolute(requestedCwd)) { fail(`working folder must be an absolute path: ${requestedCwd}`); return; }
    let cwd = sourceCwd ?? requestedCwd
      ?? cfg.registeredRepos?.find((folder) => isAbsolute(folder) && isDirectory(folder))
      ?? defaultHiveProjectFolder(deps.hive.root()!, workerId);
    const hiveRoot = deps.hive.root();
    try {
      if (hiveRoot && inHiveProjects(hiveRoot, cwd)) cwd = makeHiveProjectFolder(hiveRoot, cwd);
    } catch (e) { fail(`working folder could not be prepared: ${String(e)}`); return; }
    if (!isAbsolute(cwd) || !isDirectory(cwd)) {
      fail(`working folder does not exist or is not a folder: ${cwd}`);
      return;
    }
    let cloneFolder = false;
    if (clone && !(await isRepo(cwd).catch(() => false))) {
      const worktrees = join(cfg.harnessHome ?? hiveRoot ?? cwd, 'worktrees');
      const folder = join(worktrees, workerId.replace(/[^A-Za-z0-9._-]/g, '-'));
      const rel = relative(resolve(worktrees), resolve(folder));
      if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
        fail('unsafe clone working folder');
        return;
      }
      if (existsSync(folder)) { fail(`clone working folder already exists: ${folder}`); return; }
      try { mkdirSync(folder, { recursive: true }); }
      catch (e) { fail(`clone working folder could not be made: ${String(e)}`); return; }
      cwd = folder;
      cloneFolder = true;
    }

    const engine = cloneEngine(request, clone ? { ...card, provider: card?.provider ?? clone.provider } : null);
    const launch = buildWorkerLaunch({
      requestCommand: engine.command,
      requestProvider: engine.provider,
      requestModel: engine.model,
      fallbackModel: cfg.subAgentDefaultModel,
      defaultCommand: cfg.defaultCommand,
      autoMode: cfg.autoMode === true
    });
    const provider = inferAgentProvider(launch.command, engine.provider ?? clone?.provider ?? cfg.godProvider);
    if (!isSafeCommandName(launch.bin) && !/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(launch.bin)) {
      fail(`refusing unsafe engine command: ${launch.bin}`);
      return;
    }
    if (!deps.ptyManager.isCommandAvailable(launch.bin)) { fail(`engine CLI is not installed: ${launch.bin}`); return; }
    const source = from === (registry.godId ?? GOD) ? null : registry.agents[from];
    if (from !== (registry.godId ?? GOD) && !source) { fail('requester is no longer an active agent'); return; }

    const name = clone ? `${clone.name} (temp)` : typeof request.name === 'string' && request.name.trim()
      ? request.name.trim() : `Temp ${reqId.slice(0, 12)}`;
    const meta = {
      id: workerId, name, provider, role: 'temp' as const, cwd,
      ...(clone?.capabilities ? { capabilities: clone.capabilities } : {})
    };
    const opts: AgentSpawnOptions = {
      id: workerId, cwd, command: launch.bin, args: launch.args, cols: 120, rows: 32,
      provider, hive: meta, isolate: cloneFolder ? false : clone ? true : request.isolate !== false,
      ...(clone ? { mcpAs: clone.id, ownWorktreeOnly: true } : {})
    };
    const spawner = deps.getSpawner();
    if (!spawner) { fail('agent spawner is not ready'); return; }
    let baseBranch = 'main';
    try { const branch = await getBranch(cwd); if ('current' in branch && branch.current) baseBranch = branch.current; } catch { /* display fallback */ }
    let result;
    try { result = await spawner.spawn(opts, null); } catch (e) { fail(`spawn failed: ${String(e)}`); return; }
    if (!result.ok) { fail(`spawn failed: ${result.error ?? 'unknown error'}`); return; }

    const worker: LiveWorker = {
      workerId, reqId, name, job: objective, from,
      cloneOf: clone?.id ?? null, baseBranch, spawnedAt: Date.now(),
      ...(cloneFolder ? { ownedFolder: cwd } : {}),
      ...(typeof request.tokenCap === 'number' && Number.isFinite(request.tokenCap) && request.tokenCap > 0 ? { tokenCap: request.tokenCap } : {}),
      model: modelFromArgs(opts.args ?? []), effort: effortFromArgs(opts.args ?? [])
    };
    live.set(workerId, worker);
    const line = [launch.bin, ...launch.args].join(' ');
    deps.broadcast('hive:agentSpawned', spawnedCard({
      id: workerId, name, provider: opts.provider ?? provider, cwd: result.worktreePath ?? cwd,
      command: line, args: opts.args, role: 'temp', worktreePath: result.worktreePath,
      character: card?.character, accent: card?.accent
    }));
    try {
      const prefix = from === (registry.godId ?? GOD)
        ? '[TEMP JOB] You are a temp: one job, and no human is watching in the app. Work autonomously; do not ask interactive questions. The job: '
        : `[REPORT] ${from} started you. Send your act:"done" message to "${from}".\n\n[TEMP JOB] Work autonomously on this one job: `;
      const suffix = `\n\n[DONE] When finished, send ${from} one outbox message with act:"done" and a short result summary. Do not push to a remote.`;
      deps.hive.send({
        to: workerId, conversation: `worker-${reqId}`, act: 'request', subject: name,
        body: `${prefix}${objective}${suffix}`
      }, from);
    } catch (e) {
      console.error('[worker] objective delivery failed:', workerId, e);
    }
    archive(file, '.done', `${reqId}.json`);
  };

  const tick = async (): Promise<void> => {
    if (runningTick || !deps.hive.enabled()) return;
    runningTick = true;
    try {
      const cfg = deps.readConfig();
      const defaultCap = typeof cfg.defaultWorkerTokenCap === 'number' && cfg.defaultWorkerTokenCap > 0 ? cfg.defaultWorkerTokenCap : 0;
      const idleLimit = Math.max(1, cfg.workerIdleTimeoutMinutes ?? 20) * 60_000;
      for (const worker of [...live.values()]) {
        const done = workerDone(worker);
        if (done) { finish(worker, 'done'); continue; }
        const cap = worker.tokenCap ?? defaultCap;
        if (cap > 0 && tokenUsage(worker.workerId) > cap) {
          finish(worker, 'token-cap', `token use exceeded ${cap.toLocaleString()}`);
          continue;
        }
        const idle = deps.ptyManager.idleFor(worker.workerId);
        if (idle === undefined) { finish(worker, 'idle', 'terminal exited before a done message'); continue; }
        if (idle > idleLimit) finish(worker, 'idle', `no terminal output for ${Math.round(idle / 60_000)} minutes`);
      }

      const maxWorkers = Math.max(1, cfg.maxConcurrentWorkers ?? 4);
      if (cfg.orchestratorMaySpawn === false || live.size >= maxWorkers) return;
      const queues = requestDirs();
      const requesterCap = resolveMaxTempsPerAgent(cfg.maxTempsPerAgent);
      for (const q of queues) {
        const fromGod = q.from === (deps.hive.registry().godId ?? GOD);
        if (!fromGod && [...live.values()].filter((w) => w.from === q.from).length >= requesterCap) continue;
        let files: string[];
        try { files = readdirSync(q.dir).filter((f) => f.endsWith('.json')).sort(); }
        catch { continue; }
        for (const file of files) {
          if (live.size >= maxWorkers) return;
          if (!fromGod && [...live.values()].filter((w) => w.from === q.from).length >= requesterCap) break;
          await runRequest(join(q.dir, file), q.from);
        }
      }
    } catch (e) {
      console.error('[worker] controller tick failed:', e);
    } finally {
      runningTick = false;
    }
  };

  return {
    start: () => {
      if (timer || !deps.hive.enabled()) return;
      // Worker PTYs are process-local. Reconcile temp agents left active by a
      // prior server process, keep their working folders, and tell god they
      // need a deliberate retry instead of silently claiming they are running.
      const registry = deps.hive.registry();
      for (const agent of Object.values(registry.agents)) {
        if (!agent.id.startsWith(TEMP_ID_PREFIX)) continue;
        if (agent.archived) {
          if (agent.cwd && existsSync(agent.cwd)) preserved.set(agent.id, {
            workerId: agent.id, wtPath: agent.cwd, baseBranch: 'unknown', preservedAt: agent.lastSeen ?? Date.now()
          });
          continue;
        }
        const path = agent.cwd && existsSync(agent.cwd) ? agent.cwd : undefined;
        deps.hive.setArchived(agent.id, true);
        deps.broadcast('hive:agentArchived', { id: agent.id });
        if (path) preserved.set(agent.id, { workerId: agent.id, wtPath: path, baseBranch: 'unknown', preservedAt: Date.now() });
        notify(registry.godId ?? GOD, '[worker interrupted by server restart]',
          `${agent.name} (${agent.id}) was active when the server stopped. Its working folder${path ? ` is preserved at ${path}` : ' could not be found'}. Review it before starting a replacement.`);
      }
      const dir = requestDirs()[0]?.dir;
      if (dir) { try { mkdirSync(dir, { recursive: true }); } catch (e) { console.warn('[worker] request queue unavailable:', e); } }
      timer = setInterval(() => { void tick(); }, TICK_MS);
    },
    stop: () => {
      if (timer) clearInterval(timer);
      timer = null;
      for (const worker of [...live.values()]) finish(worker, 'interrupted', 'server is shutting down');
    },
    list: () => {
      const cfg = deps.readConfig();
      const now = Date.now();
      const cap = typeof cfg.defaultWorkerTokenCap === 'number' && cfg.defaultWorkerTokenCap > 0 ? cfg.defaultWorkerTokenCap : 0;
      const rows = [...live.values()].map((w) => ({
        workerId: w.workerId, reqId: w.reqId, name: w.name, job: w.job, model: w.model, effort: w.effort,
        baseBranch: w.baseBranch, spawnedAt: w.spawnedAt, ageMs: Math.max(0, now - w.spawnedAt),
        idleMs: deps.ptyManager.idleFor(w.workerId) ?? null, tokensUsed: tokenUsage(w.workerId),
        tokenCap: w.tokenCap ?? (cap || null), hasSlack: false, releasing: !!w.releasing,
        status: w.releasing ? 'releasing' : 'working', from: w.from, cloneOf: w.cloneOf
      }));
      return { live: rows, preserved: [...preserved.values()], maxWorkers: Math.max(1, cfg.maxConcurrentWorkers ?? 4) };
    },
    stopWorker: (workerId) => {
      const worker = live.get(workerId);
      if (!worker) return { ok: false, error: 'no such live worker' };
      finish(worker, 'stopped', 'stopped from the Workers screen');
      return { ok: true };
    }
  };
}
