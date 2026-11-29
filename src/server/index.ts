/**
 * Munder Difflin — standalone web server entry point.
 *
 * This is the Phase 1 server: it replaces the Electron main process with a
 * Node.js HTTP + WebSocket server that the browser connects to. All existing
 * backend modules (pty, hive, hooks, memory, knowledge, git, telemetry, etc.)
 * are reused unchanged — only the host, paths, and transport layer are new.
 *
 * Start with:  npm run dev:server
 * Or via:      npm run dev:web
 *
 * The server binds:
 *   - HTTP API  on http://127.0.0.1:3001
 *   - WebSocket on ws://127.0.0.1:3001/ws
 *
 * The Vite dev server for the frontend runs separately on port 3000.
 */

// FIRST: register paths and secrets before any other module loads.
// This mirrors what electronPaths.ts does for Electron.
import { ensureSecretsReady, loadOrCreateApiToken, userData, APP_VERSION, REPO_ROOT } from './serverPaths';
import { registerDataIpc } from '../main/ipc/data';
import { registerIntegrationsIpc } from '../main/ipc/integrations';
import { UsageLimits, engineEnv } from '../main/usageLimits';
import { shellPathReady } from '../main/shellEnv';
import { readWorktreeBase } from '../core/worktreeBase';
import { createMissionScheduler, mergeSavedMissions, startArmingWatch, type ArmingWatch } from '../main/automationArming';
import { createContextTriggerTimer, type ContextAction } from '../core/contextTriggerTimer';
import { AgentDemand } from '../core/agentDemand';
import { TerminalProbes } from '../main/ptySubmit';
import { DEFAULT_CONTEXT_TRIGGER, type ContextRule } from '../shared/triggers';
import { nextContextTrigger } from '../shared/contextTrigger';
import { isTempReceiver } from '../shared/responder';
import { wakesReceiver } from '../shared/hiveNudge';
import { officePaths } from '../core/paths';
import { homedir, tmpdir } from 'node:os';
import { isLoopbackHost } from './security';
import { cpSync, existsSync, readdirSync, statSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep, dirname } from 'node:path';

import { HttpApi } from './httpApi';
import { MdWebSocketServer } from './wsServer';
import { IpcRegistry } from './ipcRegistry';
import { registerPtyIpc } from '../main/ipc/pty';
import { registerCodexIpc } from '../main/ipc/codex';
import { registerAgentSetupIpc } from '../main/ipc/agentSetup';
import { applyConfigUpdate } from '../main/configUpdate';
import { analytics } from '../main/analytics';
import { registerWorkersIpc } from '../main/ipc/workers';
import { registerHiveIpc } from '../main/ipc/hive';
import { registerControlIpc } from '../main/ipc/control';
import { registerRoamerIpc } from '../main/ipc/roamer';
import { createRoamerTest } from '../main/roamer';
import { RosterStore } from '../main/roster';
import { createServerAgentSpawner, type ServerAgentSpawner } from './agentSpawn';
import { createServerWorkerManager } from './workerManager';
import { registerFilesIpc } from '../main/ipc/files';
import { revealInFileManager } from './osOpen';
import { registerWebOnlyIpc } from './webOnlyIpc';
import { registerInboundStandIns } from './inboundStandIns';
import { registerUploadsIpc } from '../main/ipc/uploads';
import { registerConfigIpc } from '../main/ipc/config';
import { createWebHost } from './webHost';
import { registerAllRoutes, redactConfig, type RouteDeps } from './routes';

import { PtyManager } from '../main/pty';
import { readConfig, writeConfig, onConfigWritten, configFileStamp, HEARTBEAT_MISSION, setAgentMcp, setAgentSkillOff, setAgentCodexMemory, saveAvatar, deleteAvatar, ensureHarnessHome, type HarnessConfig, type ScheduledMission } from '../main/config';
import { folderState, expandTilde } from '../main/fs';
import { removeCodexMemory } from '../main/codexMemory';
import * as integrations from '../main/integrations';
import { BACKEND_KEY_ENV } from './agentSpawn';
import { CUSTOM_SECRET_PREFIX, customSecretNames, customSecretRef, secretNameProblem } from '../shared/customSecrets';
import { samePath } from '../main/floorLock';
import { HiveManager } from '../main/hive';
import { HookServer } from '../core/hookServer';
import { MemoryManager } from '../main/memory';
import { KnowledgeManager } from '../main/knowledge';
import { PersistStore } from '../main/db';
import { type HookSink } from '../main/hookSink';
import { CircuitBreaker } from '../main/breaker';
import { ControlRegistry } from '../main/control';
import { MemoryReflector } from '../main/reflect';
import { HandoffJob } from '../main/handoffJob';
import { startOffice, type OfficeHandle } from '../main/office/startOffice';
import { acquireFloorLock, releaseFloorLock, describeFloorLock, type FloorIdentity } from '../main/floorLock';
import { TelemetryCollector } from '../main/telemetry';
import { ObservabilityStore } from './observability';
import { ScrollbackBuffer } from './scrollback';

const API_PORT = parseInt(process.env.MD_API_PORT || '3001', 10);
const API_HOST = process.env.MD_API_HOST || '127.0.0.1';

async function main(): Promise<void> {
  console.log('╔═══════════════════════════════════════════════════════════╗');
  console.log('║          Munder Difflin — Web Server (Phase 1)           ║');
  console.log('╚═══════════════════════════════════════════════════════════╝');
  console.log();

  if (!isLoopbackHost(API_HOST)) {
    if (process.env.MD_ALLOW_REMOTE !== '1') {
      throw new Error(`Refusing to bind non-loopback host "${API_HOST}" without MD_ALLOW_REMOTE=1`);
    }
    console.warn(`[security] WARNING: Binding non-loopback host "${API_HOST}" (MD_ALLOW_REMOTE=1)`);
  }

  // ─── 1. Secrets & API Token ───────────────────────────────────────────
  await ensureSecretsReady();
  const apiToken = loadOrCreateApiToken();
  console.log('[boot] Secret key & API token ready');

  // ─── 2. Config ────────────────────────────────────────────────────────
  const config = readConfig();
  console.log(`[boot] Config loaded (harnessHome: ${config.harnessHome ?? 'not set'})`);

  // ─── 3. HTTP + WebSocket servers ──────────────────────────────────────
  const api = new HttpApi();
  api.configureSecurity({ apiToken, port: API_PORT });
  // Production (npm run start:web): this server also serves the built app — one port, no Vite.
  const webDist = process.env.MD_WEB_DIST || join(REPO_ROOT, 'dist', 'web');
  const servingWeb = process.env.NODE_ENV === 'production' && existsSync(join(webDist, 'index.html'));
  if (servingWeb) api.serveWebApp(webDist);
  else if (process.env.NODE_ENV === 'production') console.warn(`[web] ${webDist} has no index.html — run npm run build:web`);
  const ws = new MdWebSocketServer();

  const httpServer = await api.listen(API_PORT, API_HOST);
  ws.attach(httpServer, { apiToken, port: API_PORT });
  const ipcRegistry = new IpcRegistry(ws);

  // ─── 4. Web host (replaces electronHost) ──────────────────────────────
  const host = createWebHost({
    broadcaster: ws,
    notify: (title, body) => {
      ws.broadcast('notify', { title, body });
      console.log(`[notify] ${title}: ${body}`);
    }
  });
  console.log(`[boot] Web host created (version: ${host.version})`);

  // ─── 5. Database ──────────────────────────────────────────────────────
  const db = new PersistStore();
  try {
    db.open();
    console.log('[boot] SQLite database opened');
  } catch (err) {
    console.error('[boot] Database failed to open:', err);
    // Non-fatal: the app can function without command history
  }

  // ─── 6. PTY Manager & Scrollback ─────────────────────────────────────
  const scrollback = new ScrollbackBuffer();
  const ptyOwner = ws.broadcastOwner((channel, ...args) => {
    if (channel.startsWith('pty:data:') && typeof args[0] === 'string') {
      scrollback.append(channel.slice('pty:data:'.length), args[0]);
    }
  });
  const ptyManager = new PtyManager();
  ptyManager.attachWebContents(ptyOwner);
  console.log('[boot] PTY manager ready');

  // ─── 7. Hive Manager ─────────────────────────────────────────────────
  const hive = new HiveManager(host);
  if (config.harnessHome) {
    console.log(`[boot] Hive root: ${config.harnessHome}`);
  } else {
    console.log('[boot] Hive root not set — run onboarding or set harnessHome in config');
  }

  // ─── 8. Hook server & ControlRegistry ────────────────────────────────
  const hookSink: HookSink = ws.hookSink();
  const control = new ControlRegistry();
  const breaker = new CircuitBreaker(() => {
    const c = readConfig();
    return { ...(c.circuitBreaker ?? {}), costCapUsd: c.costCapUsd, agentTokenCaps: c.agentTokenCaps };
  });
  const hookServer = new HookServer(
    hive,
    () => hookSink,
    () => readConfig(),
    control,
    breaker
  );
  console.log('[boot] Hook server & ControlRegistry ready');

  // ─── 9. Memory manager ───────────────────────────────────────────────
  const memory = new MemoryManager(
    () => readConfig().harnessHome ?? null,
    () => {
      const c = readConfig();
      return { enabled: c.semanticMemory !== false, model: c.embeddingModel ?? 'minilm' };
    }
  );
  console.log('[boot] Memory manager ready');

  // ─── 10. Knowledge manager ───────────────────────────────────────────
  const knowledge = new KnowledgeManager();
  console.log('[boot] Knowledge manager ready');

  // ─── 10b. Telemetry collector & Observability store ──────────────────
  const telemetry = new TelemetryCollector({
    emit: (channel, payload) => ws.broadcast(channel, payload),
    resolveCwd: (agentId) => hive.registry().agents[agentId]?.cwd ?? null,
    resolveSessionId: (agentId) => hive.registry().agents[agentId]?.sessionId
  });
  // Kept across restarts in the server's own database (PersistStore; table created on first use).
  const observability = new ObservabilityStore(ws, telemetry, db);
  telemetry.onAgentUsage((sample) => {
    observability.record({
      kind: 'provider',
      source: 'recorded',
      agentId: sample.agentId,
      summary: `${sample.model || 'model'} usage: ${sample.input} in / ${sample.output} out ($${sample.usd.toFixed(4)})`,
      details: { ...sample }
    });
  });
  telemetry.onApiError((agentId) => {
    breaker.recordError(agentId);
    observability.record({
      kind: 'error',
      source: 'recorded',
      agentId,
      summary: `API error reported for agent ${agentId}`,
      details: { type: 'api_error' }
    });
  });
  // Trace mode (2026-11-29, Muse): persist CLI tool spans into the
  // observability store so orchestrator/worker activity can be reviewed live
  // and after a restart while agents work in the background. The in-memory
  // span ring alone is lost on restart. Gated by config.traceMode (default
  // on); details pass through the store's secret scrubber.
  telemetry.onToolSpan((span) => {
    if (readConfig().traceMode === false) return;
    observability.record({
      kind: 'tool',
      source: 'recorded',
      agentId: span.agentId,
      summary: `${span.tool} ${span.success ? 'ok' : 'failed'}${span.durationMs ? ` (${Math.round(span.durationMs)}ms)` : ''}`,
      details: { tool: span.tool, success: span.success, durationMs: span.durationMs, sessionId: span.sessionId }
    });
  });
  let agentSpawner: ServerAgentSpawner | null = null;
  const ptyToAgent = new Map<string, string>();
  const roster = new RosterStore(() => readConfig().harnessHome);
  const terminalProbes = new TerminalProbes();
  const agentDemand = new AgentDemand({
    running: (id) => [...ptyToAgent].some(([ptyId, agentId]) => agentId === id && ptyManager.info(ptyId) !== null),
    start: async (id) => {
      if (!agentSpawner) throw new Error('agent spawner is not ready');
      await agentSpawner.wakeAgent(id);
    },
    stop: (id) => {
      if (!agentSpawner) throw new Error('agent spawner is not ready');
      const result = agentSpawner.sleepAgent(id);
      if (!result.ok) throw new Error(result.error ?? `${id} could not sleep`);
    },
    exempt: (id) => {
      const a = hive.registry().agents[id];
      return !a || id === hive.registry().godId || a.isGod === true || a.role === 'temp' || a.isAssistant === true;
    },
    busy: (id) => {
      if (hive.inboxBacklog(id) > 0) return true;
      const ptyId = [...ptyToAgent].find(([, agentId]) => agentId === id)?.[0];
      const lastOutput = ptyId ? ptyManager.lastOutputAt(ptyId) : undefined;
      return lastOutput !== undefined && Date.now() - lastOutput < 15_000;
    },
    minutes: () => readConfig().agentIdleMinutes,
    canSleep: async (id) => {
      const ptyId = [...ptyToAgent].find(([, agentId]) => agentId === id)?.[0];
      const info = ptyId ? ptyManager.info(ptyId) : null;
      if (!ptyId || !info) return false;
      const probe = await terminalProbes.request((requestId) => ptyManager.sendToOwner(ptyId, 'terminal:probe', {
        id: requestId, ptyId, cols: info.cols, rows: info.rows
      }));
      return probe?.safe === true;
    },
    sleeping: (id, asleep) => { hive.setSleeping(id, asleep); }
  });
  let agentDemandTimer: ReturnType<typeof setInterval> | null = null;
  const workerManager = createServerWorkerManager({
    hive, ptyManager, getSpawner: () => agentSpawner, readConfig,
    readRoster: () => roster.read(),
    agentUsage: (id) => telemetry.getAgentUsage(id) ?? null,
    broadcast: (channel, payload) => { ws.broadcast(channel, payload); }
  });
  ptyManager.setExitHandler((id, exitCode, info) => {
    agentSpawner?.teardown(id);
    // No broadcast here: PtyManager already sends pty:exit:<id> to the pty's owner (all tabs).
    scrollback.scheduleFree(id);
    observability.record({
      kind: exitCode && exitCode !== 0 ? 'error' : 'terminal',
      source: 'recorded',
      agentId: id,
      summary: `Terminal ${id} exited with code ${exitCode ?? 'unknown'}`,
      details: { exitCode, info }
    });
  });
  const telStart = await telemetry.start();
  if (telStart.ok) {
    console.log(`[boot] Telemetry OTLP collector listening at ${telStart.endpoint}`);
    if (telStart.endpoint) hive.setOtelEndpoint(telStart.endpoint);
  } else {
    console.warn(`[boot] Telemetry collector failed to start: ${telStart.error}`);
  }

  // ─── 10c. Office Engine (Step 3) ──────────────────────────────────────
  const reflector = new MemoryReflector(
    () => readConfig().harnessHome ?? null,
    () => {
      const c = readConfig();
      return {
        enabled: c.reflectEnabled !== false,
        intervalMs: c.reflectIntervalMs ?? 1_800_000,
        byteTriggerPct: c.reflectByteTriggerPct ?? 50,
        sectionTrigger: c.reflectSectionTrigger ?? 50,
        recentKeep: c.reflectRecentKeep ?? 12,
        minBytes: c.reflectMinBytes ?? 16_384
      };
    },
    (event) => { try { hive.appendLog(event); } catch { /* best-effort */ } }
  );
  const handoffJob = new HandoffJob(
    () => readConfig().harnessHome ?? null,
    (event) => { try { hive.appendLog(event); } catch { /* best-effort */ } }
  );

  // Timers belong to the office lifecycle: they arm only after the hive router
  // is live and are cleared before the office tears down. Heartbeat behavior
  // reads only server-owned hive and PTY signals.
  let missionScheduler: ReturnType<typeof createMissionScheduler>;
  const heartbeatSeenInbox = new Set<string>();
  const systemHeartbeatSenders = new Set(['heartbeat', 'scheduler', 'breaker', 'system']);
  const newestMtime = (paths: string[]): number => {
    let newest = 0;
    for (const path of paths) { try { newest = Math.max(newest, statSync(path).mtimeMs); } catch { /* absent */ } }
    return newest;
  };
  const heartbeatFloorQuiet = (thresholdMs: number): boolean => {
    const root = hive.root();
    if (!root) return false;
    const signals = [newestMtime([join(root, 'log.jsonl')])];
    const agentsDir = join(root, 'agents');
    try {
      for (const id of readdirSync(agentsDir)) {
        const dir = join(agentsDir, id);
        signals.push(newestMtime([join(dir, 'inbox'), join(dir, 'outbox', '.sent')]));
      }
    } catch { /* no agent folders yet */ }
    for (const pty of ptyManager.list()) signals.push(pty.lastOutputAt);
    const newest = Math.max(0, ...signals);
    return newest > 0 && Date.now() - newest > thresholdMs;
  };
  const heartbeatLooksStuck = (windowMs: number): boolean => {
    const root = hive.root();
    if (!root) return false;
    const reg = hive.registry();
    for (const [id, agent] of Object.entries(reg.agents)) {
      if (id === reg.godId || agent.archived || agent.stopped || agent.role === 'temp' || agent.isAssistant) continue;
      const entry = [...ptyToAgent].find(([, agentId]) => agentId === id);
      if (!entry || Date.now() - (ptyManager.lastOutputAt(entry[0]) ?? 0) > 15_000) continue;
      const dir = join(root, 'agents', id);
      const activity = newestMtime([
        join(dir, 'inbox'), join(dir, 'inbox', '.done'), join(dir, 'outbox'),
        join(dir, 'outbox', '.sent'), join(dir, 'memory.md')
      ]);
      if (activity > 0 && Date.now() - activity > windowMs) return true;
    }
    return false;
  };
  const heartbeatActionableInboxCount = (): number => {
    const godId = hive.registry().godId;
    if (!godId) return 0;
    let count = 0;
    for (const msg of hive.inbox(godId)) {
      if (systemHeartbeatSenders.has(msg.from) || !wakesReceiver(msg) || heartbeatSeenInbox.has(msg.id)) continue;
      heartbeatSeenInbox.add(msg.id);
      count += 1;
    }
    return count;
  };
  const heartbeatDigest = (quietMs: number, actionable: number): string => {
    const reg = hive.registry();
    const active = Object.entries(reg.agents).filter(([id, a]) => id !== reg.godId && !a.archived && !a.stopped);
    const names = active.map(([, a]) => a.name).join(', ') || '—';
    const inboxNames = active.filter(([id]) => hive.inbox(id).length > 0).map(([, a]) => a.name);
    const log = hive.logTail(8).map((event) => { try { return JSON.stringify(event); } catch { return ''; } }).filter(Boolean).join('\n');
    const headline = actionable > 0
      ? `Floor heartbeat — ${actionable} actionable inbox message(s) are waiting for you. Read your inbox and act on them.`
      : `Floor heartbeat — the floor has been quiet for about ${Math.round(quietMs / 60_000)} minutes.`;
    return [headline, `Active agents (${active.length}): ${names}.`,
      inboxNames.length ? `Undrained inboxes: ${inboxNames.join(', ')}.` : 'No undrained agent inboxes.',
      '', 'Board:', hive.board().split('\n').slice(0, 10).join('\n').trim(), '', 'Recent activity:', log || '(none)'
    ].join('\n');
  };
  const armHeartbeat = (mission: ScheduledMission): void => {
    const base = mission.intervalMs;
    const quietMs = mission.quietThresholdMs ?? 300_000;
    const beat = (): void => {
      let next = base;
      try {
        const actionable = heartbeatActionableInboxCount();
        if (heartbeatFloorQuiet(quietMs) || actionable > 0) {
          const godId = hive.registry().godId ?? 'god';
          hive.send({ to: godId, act: 'request', subject: 'Heartbeat', body: heartbeatDigest(quietMs, actionable) }, 'heartbeat');
          next = Math.round(base * 2.5);
        } else if (heartbeatLooksStuck(quietMs)) {
          next = Math.max(30_000, Math.round(base / 4));
        }
        const current = readConfig().missions ?? [];
        writeConfig({ missions: current.map((m) => m.id === mission.id ? { ...m, lastFiredAt: Date.now() } : m) });
        ws.broadcast('missions:updated', undefined);
      } catch (e) { console.error('[heartbeat]', e); }
      const entry = missionScheduler.timers.get(mission.id) ?? {};
      entry.timeout = setTimeout(beat, next);
      missionScheduler.timers.set(mission.id, entry);
    };
    const remaining = Math.max(0, base - (Date.now() - (mission.lastFiredAt ?? 0)));
    missionScheduler.timers.set(mission.id, { timeout: setTimeout(beat, remaining) });
  };
  missionScheduler = createMissionScheduler({
    readMissions: () => readConfig().missions ?? [],
    fire: (mission: ScheduledMission) => {
      try {
        if (mission.kind !== 'compact' && hive.enabled()) {
          hive.send({
            to: isTempReceiver(mission.to) ? 'god' : mission.to,
            act: 'request', subject: mission.label, body: mission.body
          }, 'scheduler');
        }
        if (mission.autoCompact || mission.kind === 'compact') {
          ws.broadcast('trigger:context', { action: 'compact', rule: contextRule('compact') });
        }
        const missions = readConfig().missions ?? [];
        writeConfig({ missions: missions.map((m) => m.id === mission.id ? { ...m, lastFiredAt: Date.now() } : m) });
        ws.broadcast('missions:updated', undefined);
      } catch (e) {
        console.error('[scheduler] mission', mission.id, e);
      }
    },
    armHeartbeat
  });
  const contextRule = (action: ContextAction): ContextRule =>
    readConfig().contextTrigger?.[action] ?? DEFAULT_CONTEXT_TRIGGER[action];
  const CONTEXT_LAST_RUN_KV_KEY = 'triggers.context.lastRun';
  const contextTriggerTimer = createContextTriggerTimer({
    rule: contextRule,
    readLastRun: () => db.getKv<Record<string, number>>(CONTEXT_LAST_RUN_KV_KEY),
    writeLastRun: (map) => db.setKv(CONTEXT_LAST_RUN_KV_KEY, map),
    fire: (action, rule) => { ws.broadcast('trigger:context', { action, rule }); },
    onError: (action, e) => console.error('[triggers] context', action, e)
  });
  let automationArming: ArmingWatch | null = null;
  let stopContextConfigWatch: (() => void) | null = null;

  // One floor per hive (src/main/floorLock.ts): the web server takes the same
  // `<hive>/.floor-lock` as the desktop app, with ITS data dir as identity, so a
  // hive the desktop app (or another web server) holds is never run twice.
  const floorMe: FloorIdentity = { pid: process.pid, userData, version: host.version };
  let office: OfficeHandle | null = null;
  let officeHome: string | null = null;
  let officeHiveRoot: string | null = null;
  let officeRefusal: string | null = null;

  const ensureOfficeStarted = (): boolean => {
    if (office?.started) return true;
    if (!hive.enabled()) return false;
    const hiveRoot = hive.root();
    officeRefusal = null;
    office = startOffice(host, {
      beforeGate: () => {
        if (!hiveRoot) return true;
        const r = acquireFloorLock(hiveRoot, floorMe);
        if (r.ok) {
          if (r.cleared) console.log(`[floor] cleared a stale floor lock on ${hiveRoot} (${describeFloorLock(r.cleared)})`);
          console.log(`[floor] lock taken on ${hiveRoot} (pid ${process.pid})`);
          return true;
        }
        if (r.error === 'io') {
          // Same rule as the desktop app: a read-only folder doesn't stop the start.
          console.warn(`[floor] could not write the floor lock on ${hiveRoot}: ${r.detail}; starting unguarded`);
          return true;
        }
        officeRefusal = `This hive is open in another Munder Difflin window or server (${describeFloorLock(r.lock)}). Close it, or choose a different folder.`;
        console.error(`[floor] REFUSED: ${hiveRoot} is open elsewhere (${describeFloorLock(r.lock)})`);
        return false;
      },
      hive,
      ptyManager,
      control,
      breaker,
      telemetry,
      hookServer,
      memory,
      knowledge,
      db,
      reflector,
      handoffJob,
      onDemandWake: (id) => {
        if (hive.registry().agents[id]?.sleeping) {
          void agentDemand.wake(id).catch((e) => console.warn('[agent-wake]', id, String(e)));
        }
      },
      beforeHooks: () => {
        workerManager.start();
        if (agentDemandTimer) clearInterval(agentDemandTimer);
        agentDemandTimer = setInterval(() => {
          const ids = Object.keys(hive.registry().agents);
          for (const [ptyId, agentId] of ptyToAgent) {
            agentDemand.touch(agentId, ptyManager.lastOutputAt(ptyId) ?? Date.now());
          }
          void agentDemand.tick(ids).catch((e) => console.warn('[agent-demand]', String(e)));
        }, 15_000);
        const saved = readConfig();
        if (!saved.heartbeatSeeded) {
          const missions = saved.missions ?? [];
          writeConfig({
            missions: missions.some((m) => m.id === HEARTBEAT_MISSION.id)
              ? missions : [...missions, { ...HEARTBEAT_MISSION, lastFiredAt: Date.now() }],
            heartbeatSeeded: true
          });
        }
        missionScheduler.sync();
        contextTriggerTimer.sync();
        automationArming?.stop();
        automationArming = startArmingWatch({
          readConfig,
          configStamp: configFileStamp,
          missions: missionScheduler,
          reconcileWebhooks: () => undefined,
          onMissionsRearmed: () => { ws.broadcast('missions:updated', undefined); },
          subscribe: (listener) => onConfigWritten(() => listener())
        });
        stopContextConfigWatch?.();
        stopContextConfigWatch = onConfigWritten(() => contextTriggerTimer.sync());
      },
      onStop: () => {
        workerManager.stop();
        if (agentDemandTimer) clearInterval(agentDemandTimer);
        agentDemandTimer = null;
        automationArming?.stop();
        automationArming = null;
        stopContextConfigWatch?.();
        stopContextConfigWatch = null;
        missionScheduler.clear();
        contextTriggerTimer.clear();
      }
    });
    if (office.started) {
      officeHome = readConfig().harnessHome ?? null;
      officeHiveRoot = hiveRoot;
      console.log('[boot] Office engine started (router, hygiene, retention, hooks)');
    } else {
      office = null;
    }
    return office?.started ?? false;
  };

  const officeStatus = () => ({
    running: !!office?.started,
    home: officeHome,
    refused: officeRefusal
  });

  if (config.harnessHome) {
    ensureOfficeStarted();
  } else {
    // Still start hook listeners so /api/health & hook registration work before onboarding
    hookServer.start();
    await hookServer.startHttp();
  }

  // ─── 11. Register API routes & Shared IPC handlers ────────────────────
  let lastFloorState: string | null = null;
  registerWorkersIpc(ipcRegistry, {
    hive,
    roster,
    listWorkers: () => workerManager.list(),
    stopWorker: (workerId) => workerManager.stopWorker(workerId),
    // Same dedupe as the desktop app: an unchanged floor state writes no log line.
    onFloorState: (state) => {
      if (state === lastFloorState) return false;
      lastFloorState = state;
      return true;
    }
  });
  registerControlIpc(ipcRegistry, { host, control });
  // The Roamer's dummy test roam for Settings (src/main/roamer.ts).
  registerRoamerIpc(ipcRegistry, {
    testRoam: createRoamerTest({
      registry: () => hive.registry(),
      send: (partial, from) => { hive.send(partial, from); },
      appendLog: (entry) => hive.appendLog(entry),
      readConfig: () => host.readConfig(),
      harnessHome: () => host.readConfig().harnessHome ?? null
    })
  });
  registerWebOnlyIpc(ipcRegistry);
  // Slack/webhooks/Telegram/trigger history: honest read-only stand-ins until that code is shared.
  registerInboundStandIns(ipcRegistry, { onTriggerHistoryChanged: () => ws.broadcastArgs('triggerHistory:updated', []) });
  // The browser's upload path: every browser file has no path here, so it is saved by its bytes.
  registerUploadsIpc(ipcRegistry, { tempDir: () => tmpdir() });
  const presentConfig = (cfg: HarnessConfig) => redactConfig(cfg);
  const configHomeHandler = async (_evt: unknown, payload: unknown) => {
    const p = (payload ?? {}) as { newHome?: unknown; mode?: unknown };
    if (typeof p.newHome !== 'string' || !p.newHome.trim()) return { ok: false, error: 'invalid newHome' };
    const expandedHome = expandTilde(p.newHome);
    if (!isAbsolute(expandedHome)) return { ok: false, error: 'Home folder must be an absolute path.' };
    const newHome = resolve(expandedHome);
    const oldRaw = readConfig().harnessHome;
    const oldHome = oldRaw ? resolve(oldRaw) : null;
    if (oldHome && samePath(oldHome, newHome)) return { ok: false, error: 'That is already the current home folder.' };
    if (oldHome) {
      const a = relative(oldHome, newHome);
      const b = relative(newHome, oldHome);
      const nested = (r: string) => r === '' || (r !== '..' && !r.startsWith(`..${sep}`) && !isAbsolute(r));
      if (nested(a) || nested(b)) return { ok: false, error: 'Pick a folder that is not inside (or a parent of) the current home.' };
    }
    const office = officeStatus();
    if (office.running && office.home && !samePath(office.home, newHome)) {
      return { ok: false, error: `The office is running on ${office.home}. Stop the server, then choose the new folder.` };
    }
    if (ptyManager.list().length > 0) return { ok: false, error: 'Stop running agents before changing the office folder.' };
    const ensured = ensureHarnessHome(newHome);
    if (!ensured.ok) return ensured;
    if (p.mode !== 'fresh' && oldHome) {
      try {
        for (const item of ['hive', 'palace', 'palace.rebuilt-056', 'roster.json', 'roster-backups']) {
          const src = join(oldHome, item);
          if (existsSync(src)) cpSync(src, join(newHome, item), { recursive: true, force: true, dereference: false });
        }
      } catch (e) {
        return { ok: false, error: `Could not copy data: ${e instanceof Error ? e.message : String(e)}` };
      }
    }
    writeConfig({ harnessHome: newHome });
    ensureOfficeStarted();
    return { ok: true };
  };
  const safeWrite = (write: () => HarnessConfig) => presentConfig(write());
  registerConfigIpc(ipcRegistry, {
    present: presentConfig,
    handlers: {
      'config:get': () => presentConfig(readConfig()),
      'config:update': (_evt, input: Partial<HarnessConfig>) => {
        const patch = { ...(input ?? {}) } as Partial<HarnessConfig> & Record<string, unknown>;
        for (const key of ['hasSlackBotToken', 'hasSlackAppToken', 'hasSlackSigningSecret', 'hasWebhookSecret']) delete patch[key];
        const current = readConfig();
        // Onboarding sets the FIRST home through this call (OnboardingWizard → updateConfig), exactly
        // like the desktop app. Changing an existing home is config:changeHome's job (decision D10).
        if ('harnessHome' in patch && current.harnessHome && patch.harnessHome !== current.harnessHome) {
          throw new Error('Use config:changeHome to change the office folder.');
        }
        // Same body as the desktop settings save (src/main/configUpdate.ts): field normalisation,
        // context-message cap, hive mirrors, and — on the unset → set home transition — the office start.
        return safeWrite(() => applyConfigUpdate(patch, {
          hive,
          analytics,
          bootstrapOffice: () => { ensureOfficeStarted(); },
          afterWrite: ({ wasOnboarded, next }) => {
            if (!wasOnboarded && next.onboardingComplete) analytics.track('onboarding_completed', { provider: next.godProvider ?? 'claude' });
          }
        }));
      },
      'config:setAgentMcp': (_evt, agentId, mcpId, enabled) => safeWrite(() => setAgentMcp(agentId, mcpId, enabled)),
      'config:setAgentSkillOff': (_evt, agentId, skill, off) => safeWrite(() => setAgentSkillOff(agentId, skill, off)),
      'config:setAgentCodexMemory': (_evt, agentId, on) => {
        const root = hive.root();
        const agent = typeof agentId === 'string' && root ? hive.registry().agents[agentId] : undefined;
        if (on === true && agent?.provider !== 'codex') throw new Error('codex memory is for Codex agents only');
        const cfg = setAgentCodexMemory(agentId, on);
        if (on === false && agent && root) removeCodexMemory(join(root, 'agents', agentId as string));
        return presentConfig(cfg);
      },
      'config:skillsOffAtLaunch': () => ({}),
      'config:saveAvatar': (_evt, input) => safeWrite(() => saveAvatar(input)),
      'config:deleteAvatar': (_evt, id) => safeWrite(() => deleteAvatar(id)),
      'config:ensureHome': (_evt, path) => typeof path === 'string' && path.length > 0
        ? ensureHarnessHome(path) : { ok: false, error: 'invalid path' },
      'config:changeHome': configHomeHandler,
      'folder:state': (_evt, path) => folderState(path),
      'providerKey:set': (_evt, payload) => {
        const p = (payload ?? {}) as { backend?: unknown; key?: unknown };
        if (typeof p.backend !== 'string' || !Object.hasOwn(BACKEND_KEY_ENV, p.backend)) return { ok: false, error: 'unknown backend' };
        if (typeof p.key !== 'string' || !p.key) return { ok: false, error: 'key required' };
        return integrations.setSecret(`apikey:${p.backend}`, { kind: 'env' }, p.key);
      },
      'providerKey:has': (_evt, backend) => typeof backend === 'string' && Object.hasOwn(BACKEND_KEY_ENV, backend)
        ? integrations.hasSecret(`apikey:${backend}`) : false,
      'providerKey:clear': (_evt, backend) => {
        if (typeof backend !== 'string' || !Object.hasOwn(BACKEND_KEY_ENV, backend)) return { ok: false, error: 'unknown backend' };
        try { integrations.deleteSecret(`apikey:${backend}`); return { ok: true }; }
        catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
      },
      'customSecret:list': () => customSecretNames(integrations.listSecretRefs()),
      'customSecret:set': (_evt, payload) => {
        const p = (payload ?? {}) as { name?: unknown; value?: unknown };
        if (typeof p.name !== 'string') return { ok: false, error: 'name required' };
        const problem = secretNameProblem(p.name);
        if (problem) return { ok: false, error: `${p.name || 'name'}: ${problem === 'reserved' ? 'the harness sets this one itself' : 'use only capitals, digits and underscores'}` };
        if (typeof p.value !== 'string' || !p.value) return { ok: false, error: 'value required' };
        return integrations.setSecret(customSecretRef(p.name), { kind: 'env' }, p.value);
      },
      'customSecret:remove': (_evt, name) => {
        if (typeof name !== 'string' || secretNameProblem(name)) return { ok: false, error: 'unknown secret' };
        try { integrations.deleteSecret(customSecretRef(name)); } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
        return { ok: true };
      }
    }
  });
  // Every config write (any route, any handler) tells every tab — redacted, never the raw config.
  onConfigWritten((cfg) => ws.broadcast('config:changed', redactConfig(cfg)));
  registerFilesIpc(ipcRegistry, {
    ptyManager,
    memory,
    // The server runs on this computer, so "reveal" opens this computer's file manager.
    revealItem: (p) => revealInFileManager(p),
    // Plain Node has no OS trash. Never fall back to a permanent delete (see the fs:trash doc).
    trashItem: async () => { throw new Error('Moving to the trash is not available in the browser version yet. Delete it from your file manager.'); }
  });
  registerHiveIpc(ipcRegistry, {
    hive,
    memory,
    telemetry,
    hookServer,
    breaker,
    onSend: (msg, sender) => {
      if (sender !== 'human') return;
      observability.record({
        kind: 'communication',
        source: 'recorded',
        agentId: msg.from,
        summary: `${msg.from} -> ${msg.to}: ${msg.subject}`,
        details: { id: msg.id, from: msg.from, to: msg.to, act: msg.act, subject: msg.subject }
      });
    }
  });
  // The real agent spawn path (src/core/spawnAgent.ts via src/server/agentSpawn.ts): CLI lookup,
  // missing-CLI card, hive provisioning, hooks, model/resume flags — same as the desktop app.
  agentSpawner = createServerAgentSpawner({
    host, ptyManager, hive, memory, knowledge, hookServer, ptyToAgent, fallbackOwner: ptyOwner,
    readRoster: () => roster.read()
  });
  registerCodexIpc(ipcRegistry, agentSpawner.codex);
  registerIntegrationsIpc(ipcRegistry, { hive, brokerGrants: agentSpawner.brokerGrants, BACKEND_KEY_ENV });
  // Knowledge, history, telemetry, memory, GitHub, models, hero, integrity, missions, context
  // triggers, skills, worktrees, app info — same handlers as the desktop app (src/main/ipc/data.ts).
  const usageLimits = new UsageLimits({
    commandPath: (command) => ptyManager.commandPath(command),
    env: () => engineEnv(ptyManager.childEnv()),
    cwd: () => homedir(),
    ready: async () => { await shellPathReady(); }
  });
  registerDataIpc(ipcRegistry, {
    knowledge, persist: db, telemetry, hive, reflector, usageLimits,
    // The desktop app also falls back to engine samples (Codex/Grok readers) it runs; telemetry first, same order.
    usageProvider: { getAgentUsage: (agentId) => telemetry.getAgentUsage(agentId) ?? null },
    worktreeAdminContext: () => {
      const roots = new Set<string>();
      const home = readConfig().harnessHome;
      if (home) roots.add(join(home, 'worktrees'));
      for (const p of agentSpawner!.worktreePaths.values()) roots.add(dirname(p));
      const bases = new Map<string, string>();
      for (const [id, p] of agentSpawner!.worktreePaths) { const b = agentSpawner!.worktreeBases.get(id); if (b) bases.set(p, b); }
      return {
        roots: [...roots],
        liveCwds: [...ptyManager.list().map((t) => t.cwd), ...agentSpawner!.worktreePaths.values()],
        baseFor: (p) => bases.get(p) ?? readWorktreeBase(p) ?? undefined
      };
    },
    MODEL_CATALOG_CACHE: () => join(userData, 'model-catalog.json'),
    // Saved with the desktop app's merge rule; the office arming watch picks up
    // the resulting config write and re-arms changed schedules.
    storeMissions: (incoming) => { writeConfig({ missions: mergeSavedMissions(incoming, readConfig().missions ?? []) }); },
    syncContextTriggers: () => { contextTriggerTimer.sync(); },
    nextContextTrigger,
    skillsResourceDir: () => officePaths().bundled('skills'),
    DEV_NO_GOD: process.env.MD_NO_GOD === '1',
    userDataDir: () => userData,
    appVersion: () => APP_VERSION,
    appPath: () => REPO_ROOT,
    revealItem: (p) => revealInFileManager(p)
  });
  registerAgentSetupIpc(ipcRegistry, agentSpawner.cli);
  void agentSpawner.startBroker();
  registerPtyIpc(ipcRegistry, {
    ptyManager,
    hive,
    ptyToAgent,
    wakeAgentDemand: async (id) => {
      if (hive.registry().agents[id]?.sleeping) await agentDemand.wake(id);
    },
    onProbeReply: (id, msg) => terminalProbes.reply(id, msg),
    readRosterAgents: () => (roster.read()?.agents as Array<{ id: string; ptyId?: string }> | undefined) ?? [],
    // Every terminal is owned by the broadcast owner: all tabs see it and scrollback captures it.
    resolveOwner: () => ptyOwner,
    spawnAgent: async (opts, owner) => {
      const res = await agentSpawner!.spawn(opts, owner);
      observability.record({
        kind: res.ok ? 'terminal' : 'error',
        source: 'recorded',
        agentId: opts.hive?.id ?? opts.id,
        summary: res.ok ? `Spawned ${opts.hive?.id ?? opts.id} (${opts.command})` : `Failed to spawn ${opts.id}: ${res.error}`,
        details: { ptyId: opts.id, cwd: opts.cwd, command: opts.command, ok: res.ok, error: res.ok ? undefined : res.error }
      });
      return res;
    },
    onKillTeardown: (id) => { agentSpawner?.teardown(id); }
  });
  const deps: RouteDeps = {
    api, ws, ptyManager, ptyOwner, scrollback, hive, hookServer, memory, knowledge, db, telemetry, observability,
    onHarnessHomeReady: () => { ensureOfficeStarted(); },
    officeStatus
  };
  registerAllRoutes(deps);
  console.log('[boot] API routes registered');

  // ─── 12. Version endpoint ─────────────────────────────────────────────
  api.get('/api/version', async () => ({
    version: host.version,
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    harnessHome: config.harnessHome
  }));

  // ─── Done ─────────────────────────────────────────────────────────────
  console.log();
  console.log(`  API:        http://${API_HOST}:${API_PORT}`);
  console.log(`  WebSocket:  ws://${API_HOST}:${API_PORT}/ws`);
  console.log(`  Health:     http://${API_HOST}:${API_PORT}/api/health`);
  console.log();
  // Production: the page hands out the token as a cookie, so the URL carries none.
  console.log(servingWeb ? `  Open in browser: http://127.0.0.1:${API_PORT}/` : `  Open in browser: http://localhost:3000/?token=${apiToken}`);
  console.log();

  // ─── Graceful shutdown ────────────────────────────────────────────────
  const shutdown = async () => {
    console.log('\n[shutdown] Stopping...');
    office?.stop();
    agentSpawner?.stop();
    observability.stop();
    if (officeHiveRoot) releaseFloorLock(officeHiveRoot, floorMe);
    hookServer.stop();
    hookServer.stopHttp();
    telemetry.stop();
    ws.close();
    await api.close();
    ptyManager.killAll();
    db.close();
    console.log('[shutdown] Done.');
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Keep the process alive
  process.stdin.resume();
}

main().catch((err) => {
  console.error('Fatal error during server startup:', err);
  process.exit(1);
});
