/**
 * THE WEB SERVER'S AGENT SPAWN PATH.
 *
 * Builds the `SpawnDeps` for `createSpawnAgent` (src/core/spawnAgent.ts — the same, host-agnostic
 * spawn path the desktop app uses: provider inference, missing-CLI card, worktree isolation, hive
 * provisioning, model/resume flags, hooks, PTY spawn). Electron builds its deps in
 * src/main/index.ts (`startAgent`); the small helpers below are ports of those, kept behaviourally
 * the same. KEEP IN SYNC with index.ts: launchEnvReady, sendCliMissing, watchSignIn, endCliSetup,
 * sendCliSetup, spawnFailReason, claudeHookTransport, BACKEND_KEY_ENV, probeCodexFolders.
 *
 * Differences from the desktop app (deliberate, documented in docs/build/progress.md):
 *  - Codex remote-control daemons: not started (the desktop app also skips them on Windows).
 *  - Keep-awake: not managed (no Electron powerSaveBlocker in a plain Node server).
 *  - Codex project-folder hold: a start that would load unapproved `.codex` folders is REFUSED
 *    with the desktop app's own message; nothing is loaded silently. Approving folders from the
 *    browser arrives with the codex:* handlers (step 4.4.6).
 *  - Integration broker: started with records + secrets only (no /limits, /models, /secrets routes yet).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { OfficeHost, PtyOwner } from '../core/host';
import { createSpawnAgent, type AgentRun, type AgentSpawnOptions, type SpawnResult } from '../core/spawnAgent';
import { findCodexHomeForSession } from '../core/codexHome';
import { officePaths } from '../core/paths';
import type { HookServer } from '../core/hookServer';
import type { PtyManager } from '../main/pty';
import type { HiveManager } from '../main/hive';
import type { MemoryManager } from '../main/memory';
import type { KnowledgeManager } from '../main/knowledge';
import { shellPathReady, shellPathGeneration } from '../main/shellEnv';
import { CliLoginWatcher } from '../main/cliLoginWatcher';
import { WorkerWakeWatchdog } from '../main/workerWake';
import { IntegrationBroker } from '../main/integrationBroker';
import { BrokerGrants } from '../main/brokerAccess';
import * as integrations from '../main/integrations';
import { checkSignedIn, hasSignInCheck } from '../main/cliReadiness';
import { chooseHookTransport, httpHookAllowlistReason, claudeVersionOnce, type HookTransport } from '../main/hookTransport';
import { readConfig, ensureClaudePermissionsAccepted, modelForRole, allowCodexLayerFolders, withdrawCodexLayerFolder } from '../main/config';
import { buildLoginScript, buildManualSetupScript } from '../main/cliInstall';
import type { SpawnFailReason } from '../main/analytics';
import { codexLayers, setsProjectRootMarkers, codexFoldersNeedingOk, codexLayerLoads, codexFolderListing } from '../main/codexLayers';
import type { AgentProvider } from '../shared/agentProvider';
import type { CliMissingState } from '../shared/cliMissing';
import type { CliSetupState } from '../shared/cliSetup';
import { providerLoginArgs, setupCanGoManual, setupCanStart, setupCanStartAnyway } from '../shared/cliSetup';
import { loginLinkToOpen } from '../shared/cliLogin';
import { joinCommandLine } from '../shared/commandLine';
import { spawnedCard } from '../shared/spawnedCard';
import { buildWorkerLaunch } from '../main/workerLaunch';

type Owner = PtyOwner;

export interface ServerSpawnDeps {
  host: OfficeHost;
  ptyManager: PtyManager;
  hive: HiveManager;
  memory: MemoryManager;
  knowledge: KnowledgeManager;
  hookServer: HookServer;
  /** pty id → hive agent id (shared with the pty IPC handlers). */
  ptyToAgent: Map<string, string>;
  /** Where events go when the pty's own browser tab is gone: all tabs. */
  fallbackOwner: Owner;
  /** The renderer's durable launch cards, used to reconstruct a wake after server restart. */
  readRoster(): { agents?: unknown[]; archived?: unknown[]; restorable?: unknown[] } | null;
}

export interface ServerAgentSpawner {
  spawn: (opts: AgentSpawnOptions, owner: Owner | null) => Promise<SpawnResult>;
  /** Suspend and resume a lasting agent without losing its in-process launch recipe. */
  sleepAgent: (agentId: string) => { ok: boolean; error?: string };
  wakeAgent: (agentId: string) => Promise<void>;
  /** pty id → worktree path / base branch the spawn path made (for the worktree list, like the desktop app). */
  worktreePaths: ReadonlyMap<string, string>;
  worktreeBases: ReadonlyMap<string, string>;
  /** Integration grants for running agents (re-granted when integrations change). */
  brokerGrants: { onIntegrationsChanged(): void };
  /** Forget everything held for a pty (its exit or kill), like the desktop app's teardown. */
  teardown: (ptyId: string) => void;
  /** Start the loopback integration broker (agents get MD_BROKER_URL/TOKEN). */
  startBroker: () => Promise<void>;
  stop: () => void;
  codex: {
    allowHeld: (id: string) => Promise<SpawnResult> | { ok: false; error: string };
    held: (id: string) => unknown | null;
    waiting: () => Array<{ folder: string; loads: unknown[] }>;
    allowWaiting: (folder: string) => { ok: boolean; error?: string };
    allowed: () => string[];
    withdraw: (folder: string) => string[];
  };
  cli: {
    install: (id: string) => Promise<unknown>;
    missingState: (id: string) => CliMissingState | null;
    setupState: (id: string) => CliSetupState | null;
    start: (id: string, mode?: unknown) => Promise<unknown> | { ok: false; error: string };
    login: (id: string) => Promise<{ ok: boolean; error?: string }>;
    manual: (id: string) => Promise<{ ok: boolean; error?: string }>;
    loginAction: (payload: unknown) => Promise<{ ok: boolean; error?: string; openUrl?: string }>;
  };
}

/** Same rule as the desktop app (index.ts spawnFailReason). */
export function spawnFailReason(error?: string): SpawnFailReason {
  if (error?.startsWith('cwd does not exist')) return 'cwd_missing';
  if (error?.includes('already exists')) return 'already_running';
  return 'spawn_error';
}

/** BYOK keys the non-Claude engines read from env (same table as index.ts). */
export const BACKEND_KEY_ENV: Record<string, string> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  google: 'GEMINI_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  groq: 'GROQ_API_KEY'
};
const providerKeyRef = (backend: string): string => `apikey:${backend}`;
const SIGNIN_POLL_MS = 3000;

export function createServerAgentSpawner(d: ServerSpawnDeps): ServerAgentSpawner {
  const { host, ptyManager, hive, memory, knowledge, hookServer, ptyToAgent } = d;

  const send = (owner: Owner | null | undefined, channel: string, payload: unknown): void => {
    const target = owner && !owner.isDestroyed() ? owner : d.fallbackOwner;
    try { target.send(channel, payload); } catch { /* client gone */ }
  };

  // ── launch environment (index.ts launchEnvReady) ───────────────────────────
  let launcherGeneration = -1;
  async function launchEnvReady(): Promise<void> {
    await shellPathReady();
    const gen = shellPathGeneration();
    if (launcherGeneration === gen) return;
    launcherGeneration = gen;
    try { hive.refreshNodeLauncher(); } catch (e) { console.error('[hive] node launcher refresh failed:', e); }
  }

  // ── sign-in prompts read from the CLI's output ─────────────────────────────
  const ptyOwners = new Map<string, Owner | null>();
  const loginWatcher = new CliLoginWatcher((id, e) => send(ptyOwners.get(id), `pty:login:${id}`, e));
  ptyManager.setDataHook((id, data) => loginWatcher.observe(id, data));

  // ── missing CLI / setup state (index.ts) ───────────────────────────────────
  const pendingInstallRelaunch = new Map<string, { opts: AgentSpawnOptions; owner: Owner | null; bin: string; rung: string }>();
  const pendingCliMissing = new Map<string, { opts: AgentSpawnOptions; owner: Owner | null; state: CliMissingState }>();
  const pendingCliSetup = new Map<string, { opts: AgentSpawnOptions; owner: Owner | null; state: CliSetupState; poll?: ReturnType<typeof setInterval> }>();
  const agentRuns = new Map<string, AgentRun<Owner>>();
  const sleepingRuns = new Map<string, { opts: AgentSpawnOptions; owner: Owner | null }>();

  const sendCliMissing = (id: string, owner: Owner | null, state: CliMissingState): void =>
    send(owner, `pty:cli-missing:${id}`, state);
  const sendCliSetup = (id: string, owner: Owner | null, state: CliSetupState | null): void =>
    send(owner, `pty:cli-setup:${id}`, state);

  function watchSignIn(id: string, provider: AgentProvider, binPath: string, env: Record<string, string>, cwd: string): void {
    const entry = pendingCliSetup.get(id);
    if (!entry || !hasSignInCheck(provider)) return;
    let running = false;
    entry.poll = setInterval(() => {
      const cur = pendingCliSetup.get(id);
      if (cur !== entry || cur.state.phase !== 'signin' || cur.state.signedIn) { clearInterval(entry.poll); return; }
      if (running) return;
      running = true;
      void checkSignedIn(provider, binPath, env, cwd).then((st) => {
        running = false;
        if (st !== 'signed-in' || pendingCliSetup.get(id) !== entry) return;
        entry.state = { ...entry.state, signedIn: true };
        sendCliSetup(id, entry.owner, entry.state);
        clearInterval(entry.poll);
      });
    }, SIGNIN_POLL_MS);
  }

  function endCliSetup(id: string): { opts: AgentSpawnOptions; owner: Owner | null; state: CliSetupState } | undefined {
    const entry = pendingCliSetup.get(id);
    if (!entry) return undefined;
    if (entry.poll) clearInterval(entry.poll);
    pendingCliSetup.delete(id);
    return entry;
  }

  async function startAfterSetup(id: string): Promise<unknown> {
    const setup = endCliSetup(id);
    if (!setup) return { ok: false, error: 'nothing-to-start' };
    loginWatcher.forget(id);
    ptyManager.kill(id);
    if (setup.state.login === 'running') send(setup.owner, `pty:login:${id}`, { done: { outcome: 'failure', line: '' } });
    sendCliSetup(id, setup.owner, null);
    send(setup.owner, `pty:relaunch:${id}`, undefined);
    const { installNow: _install, guidedSetup: _guided, loginScript: _login, manualSetup: _manual, ...opts } = setup.opts;
    if (setup.state.phase === 'manual') ptyManager.forgetLookups();
    return spawnCore({ ...opts, noAutoInstall: setup.state.phase === 'manual' ? false : true }, setup.owner);
  }

  // ── integration broker (records + secrets only on the server, for now) ─────
  const broker = new IntegrationBroker({
    getRecord: integrations.getRecord,
    getSecret: (ref, baseUrl) => integrations.getSecret(ref, { kind: 'http', url: baseUrl }),
    log: (event) => { try { hive.appendLog({ ...event, agentId: ptyToAgent.get(event.agentId) ?? event.agentId }); } catch { /* no hive yet */ } }
  });
  const brokerGrants = new BrokerGrants(broker, () => integrations.enabledIds());

  // ── Claude native http hooks (index.ts claudeHookTransport) ────────────────
  async function claudeHookTransport(command: string, cwd: string): Promise<HookTransport> {
    await launchEnvReady();
    const endpoint = hookServer.httpEndpoint();
    if (!endpoint) return chooseHookTransport({ endpoint, version: null, allowlistReason: null });
    const bin = command.trim().split(/\s+/)[0] || command;
    const binPath = ptyManager.commandPath(bin);
    const version = binPath ? await claudeVersionOnce(binPath, ptyManager.childEnv()) : null;
    return chooseHookTransport({
      endpoint,
      version,
      allowlistReason: httpHookAllowlistReason(cwd, { configDir: process.env.CLAUDE_CONFIG_DIR })
    });
  }

  // ── Codex project-folder hold: refuse, never load silently ─────────────────
  function codexFoldersNeedingApproval(opts: AgentSpawnOptions): Array<{ folder: string; loads: unknown[] }> {
    const root = hive.root();
    let userConfig: string | null = null;
    try { userConfig = readFileSync(join(homedir(), '.codex', 'config.toml'), 'utf8'); } catch { /* none */ }
    const layers = codexLayers(opts.cwd, {
      exclude: root && opts.hive ? [join(root, 'agents', opts.hive.id, '.codex')] : [],
      walkToTop: setsProjectRootMarkers(userConfig)
    });
    // Same list as the desktop app's codexAllowedFolders(): saved opt-ins AND this run's OKs
    // (a config that can't be written keeps the OK until a restart).
    const waiting = codexFoldersNeedingOk(layers.map((l) => l.key), allowedCodex());
    // Logged at every probe that finds folders, like the desktop app's probeCodexFolders.
    if (waiting.length) hive.appendLog({ kind: 'codex-folders-held', agent: opts.hive?.id ?? null, folders: waiting });
    return waiting.map((folder) => {
      const layer = layers.find((candidate) => candidate.key === folder);
      return { folder, loads: layer ? codexLayerLoads(layer) : [{ folder, ...codexFolderListing(folder) }] };
    });
  }
  const pendingCodex = new Map<string, { opts: AgentSpawnOptions; owner: Owner | null; folders: string[]; state: { folders: unknown[] } }>();
  const waitingCodex = new Map<string, { folder: string; loads: unknown[] }>();
  const allowedCodexThisRun = new Set<string>();
  const allowedCodex = (): string[] => {
    const saved = readConfig().codexLayerOptIns;
    const values = Array.isArray(saved) ? saved.filter((f): f is string => typeof f === 'string') : [];
    return [...values, ...[...allowedCodexThisRun].filter((f) => !values.includes(f))];
  };
  const refuseCodex = (_opts: AgentSpawnOptions, folders: string[]) => {
    return {
      ok: false as const,
      error: `Codex would load this project's own settings (hooks, MCP servers or command rules) from ${folders.join(', ')}. `
        + `${folders.length === 1 ? 'It waits' : 'They wait'} for the person's OK in Settings, Codex folders; start the agent again after that.`,
      codexFolders: folders
    };
  };

  const workerWake = new WorkerWakeWatchdog();
  const worktreePaths = new Map<string, string>();
  const worktreeOrigins = new Map<string, string>();
  const worktreeBases = new Map<string, string>();
  const worktreeFinalizing = new Map<string, Promise<unknown>>();
  let restoreSlowSeq = 0;

  const spawnCore = createSpawnAgent<Owner>({
    ptyManager,
    launchEnvReady,
    ptyOwners,
    loginWatcher,
    enableCodexRemoteForSpawn: async () => false,
    ptyToAgent,
    pendingInstallRelaunch,
    pendingCliMissing,
    sendCliMissing,
    pendingCliSetup,
    agentRuns,
    watchSignIn,
    endCliSetup,
    sendCliSetup,
    hive,
    workerWake,
    memory,
    knowledge,
    nextRestoreSlowSeq: () => ++restoreSlowSeq,
    isPackaged: () => host.packaged,
    worktreePaths,
    worktreeOrigins,
    worktreeBases,
    worktreeFinalizing,
    brokerGrants,
    BACKEND_KEY_ENV,
    providerKeyRef,
    syncKeepAwake: () => { /* not managed by the web server */ },
    breakerToast: (title, body) => { if (readConfig().notifications) host.notify(title, body); },
    skillsResourceDir: () => officePaths().bundled('skills'),
    findCodexHomeForSession,
    spawnFailReason,
    claudeHookTransport,
    readConfig,
    ensureClaudePermissionsAccepted,
    modelForRole,
    integrations,
    codexHold: {
      hold: (opts, held, owner, card) => {
        const folders = codexFoldersNeedingApproval(opts);
        // Nothing to hold: drop any earlier hold for this pty (desktop: endCodexHold).
        if (!folders.length) { pendingCodex.delete(opts.id); return null; }
        const names = folders.map((f) => f.folder);
        for (const item of folders) waitingCodex.set(item.folder, item);
        if (card) {
          const state = { folders: folders.flatMap((f) => f.loads) };
          pendingCodex.set(opts.id, { opts: held, owner: owner ?? ptyOwners.get(opts.id) ?? null, folders: names, state });
          send(owner ?? ptyOwners.get(opts.id), `pty:codex-folders:${opts.id}`, state);
          const which = names.length === 1 ? 'this folder' : 'these folders';
          return { ok: false as const, error: `Codex would load this project's own settings (hooks, MCP servers or command rules) from ${names.join(', ')}. Allow ${which} to start the agent.`, codexFolders: names };
        }
        return refuseCodex(opts, names);
      },
      probe: (opts) => {
        const folders = codexFoldersNeedingApproval(opts).map((f) => f.folder);
        return folders.length ? folders : null;
      },
      commit: (id, probe, held, owner, card) => {
        const folders = probe as string[];
        const details = codexFoldersNeedingApproval(held);
        for (const item of details) waitingCodex.set(item.folder, item);
        if (!card) return refuseCodex(held, folders);
        const state = { folders: details.flatMap((f) => f.loads) };
        pendingCodex.set(id, { opts: held, owner: owner ?? ptyOwners.get(id) ?? null, folders, state });
        send(owner ?? ptyOwners.get(id), `pty:codex-folders:${id}`, state);
        const which = folders.length === 1 ? 'this folder' : 'these folders';
        return { ok: false as const, error: `Codex would load this project's own settings (hooks, MCP servers or command rules) from ${folders.join(', ')}. Allow ${which} to start the agent.`, codexFolders: folders };
      }
    }
  });

  return {
    worktreePaths,
    worktreeBases,
    brokerGrants,
    spawn: (opts, owner) => spawnCore(opts, owner),
    sleepAgent: (agentId) => {
      const pair = [...agentRuns.entries()].find(([, run]) => run.opts.hive?.id === agentId);
      if (!pair) return { ok: false, error: 'agent is not running' };
      const [ptyId, run] = pair;
      const saved = { ...run.opts, resume: true, isolate: false };
      const root = hive.root();
      if (root) {
        try { writeFileSync(join(root, 'agents', agentId, 'sleep-screen.ansi'), ptyManager.tail(ptyId), 'utf8'); } catch { /* screen is a cache */ }
      }
      const killed = ptyManager.kill(ptyId);
      if (!killed.ok) return killed;
      // PtyManager.kill removes the session synchronously, so its exit callback
      // will fail the session identity guard. Tear down the spawn bookkeeping here.
      ptyOwners.delete(ptyId);
      pendingInstallRelaunch.delete(ptyId);
      endCliSetup(ptyId);
      agentRuns.delete(ptyId);
      pendingCliMissing.delete(ptyId);
      pendingCodex.delete(ptyId);
      loginWatcher.forget?.(ptyId);
      brokerGrants.release(agentId);
      ptyToAgent.delete(ptyId);
      sleepingRuns.set(agentId, { opts: saved, owner: run.owner });
      return { ok: true };
    },
    wakeAgent: async (agentId) => {
      let saved = sleepingRuns.get(agentId);
      if (!saved) {
        const agent = hive.registry().agents[agentId];
        if (!agent?.sleeping) throw new Error(`${agentId} is not sleeping`);
        const roster = d.readRoster();
        const card = [roster?.agents, roster?.archived, roster?.restorable]
          .flatMap((rows) => Array.isArray(rows) ? rows : [])
          .find((row) => !!row && typeof row === 'object' && (row as { id?: unknown }).id === agentId) as
            { ptyId?: string; command?: string; cwd?: string; worktreePath?: string; model?: string; provider?: string } | undefined;
        const cfg = readConfig();
        const launch = buildWorkerLaunch({
          requestCommand: card?.command ?? (agent.isGod ? cfg.godCommand : undefined),
          requestProvider: card?.provider ?? agent.provider,
          requestModel: card?.model ?? (agent.isGod ? cfg.godModel : undefined),
          defaultCommand: cfg.defaultCommand,
          autoMode: cfg.autoMode === true
        });
        const cwd = card?.worktreePath && existsSync(card.worktreePath) ? card.worktreePath : card?.cwd ?? agent.cwd;
        if (!cwd) throw new Error(`${agentId} has no saved working folder`);
        saved = {
          opts: {
            id: card?.ptyId || `pty-${agentId}`, cwd,
            command: launch.bin, args: launch.args,
            provider: agent.provider, hive: agent,
            cols: 120, rows: 32, resume: true, isolate: false
          },
          owner: d.fallbackOwner
        };
      }
      const result = await spawnCore({ ...saved.opts, resume: true, isolate: false }, saved.owner ?? d.fallbackOwner);
      if (!result.ok) throw new Error(result.error ?? `${agentId} could not start`);
      sleepingRuns.delete(agentId);
      const agent = hive.registry().agents[agentId];
      if (agent) {
        const command = joinCommandLine([saved.opts.command, ...(saved.opts.args ?? [])]);
        d.fallbackOwner.send('hive:agentSpawned', spawnedCard({
          id: agentId, ptyId: saved.opts.id, name: agent.name, provider: agent.provider,
          cwd: result.cwd ?? saved.opts.cwd, command, args: saved.opts.args,
          role: agent.role, worktreePath: result.worktreePath
        }));
      }
    },
    teardown: (ptyId) => {
      ptyOwners.delete(ptyId);
      pendingInstallRelaunch.delete(ptyId);
      endCliSetup(ptyId);
      agentRuns.delete(ptyId);
      pendingCliMissing.delete(ptyId);
      pendingCodex.delete(ptyId);
      loginWatcher.forget?.(ptyId);
      const agentId = ptyToAgent.get(ptyId);
      if (agentId) {
        brokerGrants.release(agentId);
        sleepingRuns.delete(agentId);
      }
      ptyToAgent.delete(ptyId);
    },
    startBroker: async () => {
      const r = await broker.start();
      if (r.ok) {
        console.log('[broker] integration broker listening on', broker.url());
        const n = brokerGrants.onBrokerStart();
        if (n > 0) console.log(`[broker] re-granted ${n} running agent(s) via .broker`);
      } else {
        console.error('[broker] failed to start:', r.error);
      }
    },
    stop: () => {
      try { broker.stop(); } catch { /* best-effort */ }
      for (const e of pendingCliSetup.values()) if (e.poll) clearInterval(e.poll);
    },
    cli: {
      missingState: (id) => pendingCliMissing.get(id)?.state ?? null,
      setupState: (id) => pendingCliSetup.get(id)?.state ?? null,
      install: async (id) => {
        const missing = pendingCliMissing.get(id);
        if (!missing) return { ok: false, error: 'nothing-to-install' };
        const bin = missing.opts.command.trim().split(/\s+/)[0] || missing.opts.command;
        await launchEnvReady();
        if (ptyManager.isCommandAvailable(bin)) {
          pendingCliMissing.delete(id);
          send(missing.owner, `pty:relaunch:${id}`, undefined);
          return spawnCore({ ...missing.opts, noAutoInstall: true }, missing.owner);
        }
        if (missing.state.rung === 'manual') {
          sendCliMissing(id, missing.owner, missing.state);
          return { ok: true, cwd: missing.opts.cwd, cliMissing: missing.state };
        }
        return spawnCore({ ...missing.opts, installNow: true, guidedSetup: true }, missing.owner);
      },
      start: async (id, mode) => {
        const setup = pendingCliSetup.get(id);
        if (!setup) return { ok: false, error: 'nothing-to-start' };
        if (setup.state.phase === 'installing') return { ok: false, error: 'still-installing' };
        const anyway = mode === 'anyway';
        if (!setupCanStart(setup.state) && !(anyway && setupCanStartAnyway(setup.state))) return { ok: false, error: 'not-signed-in' };
        return startAfterSetup(id);
      },
      login: async (id) => {
        const entry = pendingCliSetup.get(id);
        if (!entry || entry.state.phase !== 'signin' || entry.state.login === 'running' || !entry.state.loginCommand) return { ok: false, error: 'nothing-to-run' };
        const bin = entry.opts.command.trim().split(/\s+/)[0] || entry.opts.command;
        const binPath = ptyManager.commandPath(bin) ?? bin;
        const args = providerLoginArgs(entry.state.provider);
        if (!args) return { ok: false, error: 'nothing-to-run' };
        entry.state = { ...entry.state, login: 'running' };
        sendCliSetup(id, entry.owner, entry.state);
        const result = await spawnCore({ ...entry.opts, noAutoInstall: true, isolate: false, resume: false,
          loginScript: buildLoginScript(binPath, args, entry.state.label, process.platform) }, entry.owner);
        if (result.signedIn) {
          await startAfterSetup(id);
          return { ok: true };
        }
        if (!result.ok && pendingCliSetup.get(id) === entry) {
          entry.state = { ...entry.state, login: 'failed' };
          sendCliSetup(id, entry.owner, entry.state);
        }
        return { ok: result.ok, ...(result.ok ? {} : { error: result.error }) };
      },
      manual: async (id) => {
        const setup = pendingCliSetup.get(id);
        const missing = pendingCliMissing.get(id);
        let opts: AgentSpawnOptions;
        let owner: Owner | null;
        let state: CliSetupState;
        if (setup && setupCanGoManual(setup.state)) {
          const bin = setup.opts.command.trim().split(/\s+/)[0] || setup.opts.command;
          const binPath = ptyManager.commandPath(bin) ?? bin;
          const binName = bin.split('/').pop() || bin;
          endCliSetup(id);
          ({ opts, owner } = setup);
          state = { phase: 'manual', provider: setup.state.provider, label: setup.state.label, loginCommand: null,
            manual: { reason: 'signin', command: binName } };
          opts = { ...opts, loginScript: buildManualSetupScript({ reason: 'signin', label: state.label, binName, shown: binName, exec: binPath }, process.platform) };
        } else if (missing && !setup && missing.state.provider !== 'custom' && (missing.state.command ?? missing.state.manualCommand)) {
          const command = (missing.state.command ?? missing.state.manualCommand)!;
          pendingCliMissing.delete(id);
          ({ opts, owner } = missing);
          state = { phase: 'manual', provider: missing.state.provider, label: missing.state.label, loginCommand: null,
            manual: { reason: 'install', command } };
          opts = { ...opts, loginScript: buildManualSetupScript({ reason: 'install', label: state.label, binName: missing.state.bin, shown: command, exec: command }, process.platform) };
        } else return { ok: false, error: 'nothing-to-set-up' };
        loginWatcher.forget(id);
        ptyManager.kill(id);
        pendingInstallRelaunch.delete(id);
        if (setup?.state.login === 'running') send(owner, `pty:login:${id}`, { done: { outcome: 'failure', line: '' } });
        send(owner, `pty:relaunch:${id}`, undefined);
        pendingCliSetup.set(id, { opts: { ...opts, manualSetup: true }, owner, state });
        sendCliSetup(id, owner, state);
        const result = await spawnCore({ ...opts, noAutoInstall: true }, owner);
        return { ok: result.ok, ...(result.ok ? {} : { error: result.error }) };
      },
      loginAction: async (payload) => {
        const p = (payload ?? {}) as { id?: unknown; action?: unknown; text?: unknown };
        if (typeof p.id !== 'string') return { ok: false, error: 'invalid id' };
        const prompt = loginWatcher.current(p.id);
        if (p.action === 'dismiss') { loginWatcher.dismiss(p.id); return { ok: true }; }
        if (!prompt) return { ok: false, error: 'no-prompt' };
        if (p.action === 'open-link') {
          const url = loginLinkToOpen(prompt.provider, prompt.url, { local: true });
          if (!prompt.trusted || prompt.recipe !== 'provider' || !url) return { ok: false, error: 'link-not-vouched' };
          return { ok: true, openUrl: url };
        }
        if (p.action === 'paste') {
          if (typeof p.text !== 'string' || !p.text.trim()) return { ok: false, error: 'text required' };
          const code = p.text.replace(/[\u0000-\u001f\u007f]/g, '').trim();
          return ptyManager.write(p.id, code + '\r');
        }
        return { ok: false, error: 'unknown action' };
      }
    },
    codex: {
      allowHeld: async (id) => {
        const held = pendingCodex.get(id);
        if (!held) return { ok: false, error: 'nothing-to-start' };
        pendingCodex.delete(id);
        for (const folder of held.folders) { allowedCodexThisRun.add(folder); waitingCodex.delete(folder); }
        allowCodexLayerFolders(held.folders);
        hive.appendLog({ kind: 'codex-folders-allowed', agent: held.opts.hive?.id ?? null, folders: held.folders });
        return spawnCore(held.opts, held.owner);
      },
      held: (id) => pendingCodex.get(id)?.state ?? null,
      waiting: () => [...waitingCodex.values()],
      allowWaiting: (folder) => {
        if (!waitingCodex.has(folder)) return { ok: false, error: 'not-waiting' };
        waitingCodex.delete(folder);
        allowedCodexThisRun.add(folder);
        allowCodexLayerFolders([folder]);
        hive.appendLog({ kind: 'codex-folders-allowed', agent: null, folders: [folder], via: 'settings' });
        return { ok: true };
      },
      allowed: allowedCodex,
      withdraw: (folder) => {
        const before = allowedCodex();
        allowedCodexThisRun.delete(folder);
        withdrawCodexLayerFolder(folder);
        if (before.includes(folder)) hive.appendLog({ kind: 'codex-folder-withdrawn', folder });
        return allowedCodex();
      }
    }
  };
}
