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
import { readFileSync } from 'node:fs';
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
import { readConfig, ensureClaudePermissionsAccepted, modelForRole } from '../main/config';
import type { SpawnFailReason } from '../main/analytics';
import { codexLayers, setsProjectRootMarkers, codexFoldersNeedingOk } from '../main/codexLayers';
import type { AgentProvider } from '../shared/agentProvider';
import type { CliMissingState } from '../shared/cliMissing';
import type { CliSetupState } from '../shared/cliSetup';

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
}

export interface ServerAgentSpawner {
  spawn: (opts: AgentSpawnOptions, owner: Owner | null) => Promise<SpawnResult>;
  /** Forget everything held for a pty (its exit or kill), like the desktop app's teardown. */
  teardown: (ptyId: string) => void;
  /** Start the loopback integration broker (agents get MD_BROKER_URL/TOKEN). */
  startBroker: () => Promise<void>;
  stop: () => void;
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
  function codexFoldersNeedingApproval(opts: AgentSpawnOptions): string[] {
    const root = hive.root();
    let userConfig: string | null = null;
    try { userConfig = readFileSync(join(homedir(), '.codex', 'config.toml'), 'utf8'); } catch { /* none */ }
    const layers = codexLayers(opts.cwd, {
      exclude: root && opts.hive ? [join(root, 'agents', opts.hive.id, '.codex')] : [],
      walkToTop: setsProjectRootMarkers(userConfig)
    });
    const saved = readConfig().codexLayerOptIns;
    const allowed = (Array.isArray(saved) ? saved : []).filter((f): f is string => typeof f === 'string');
    return codexFoldersNeedingOk(layers.map((l) => l.key), allowed);
  }
  const refuseCodex = (opts: AgentSpawnOptions, folders: string[]) => {
    hive.appendLog({ kind: 'codex-folders-held', agent: opts.hive?.id ?? null, folders });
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
      hold: (opts) => {
        const folders = codexFoldersNeedingApproval(opts);
        return folders.length ? refuseCodex(opts, folders) : null;
      },
      probe: (opts) => {
        const folders = codexFoldersNeedingApproval(opts);
        return folders.length ? folders : null;
      },
      commit: (_id, probe, held) => refuseCodex(held, probe as string[])
    }
  });

  return {
    spawn: (opts, owner) => spawnCore(opts, owner),
    teardown: (ptyId) => {
      ptyOwners.delete(ptyId);
      pendingInstallRelaunch.delete(ptyId);
      endCliSetup(ptyId);
      agentRuns.delete(ptyId);
      pendingCliMissing.delete(ptyId);
      loginWatcher.forget?.(ptyId);
      const agentId = ptyToAgent.get(ptyId);
      if (agentId) brokerGrants.release(agentId);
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
    }
  };
}
