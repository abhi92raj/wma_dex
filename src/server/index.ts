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
import { ensureSecretsReady, loadOrCreateApiToken, userData } from './serverPaths';
import { isLoopbackHost } from './security';

import { HttpApi } from './httpApi';
import { MdWebSocketServer } from './wsServer';
import { IpcRegistry } from './ipcRegistry';
import { registerPtyIpc } from '../main/ipc/pty';
import { registerWorkersIpc } from '../main/ipc/workers';
import { registerHiveIpc } from '../main/ipc/hive';
import { registerControlIpc } from '../main/ipc/control';
import { RosterStore } from '../main/roster';
import { createServerAgentSpawner, type ServerAgentSpawner } from './agentSpawn';
import { registerFilesIpc } from '../main/ipc/files';
import { revealInFileManager } from './osOpen';
import { registerWebOnlyIpc } from './webOnlyIpc';
import { registerConfigIpc } from '../main/ipc/config';
import { createWebHost } from './webHost';
import { registerAllRoutes, redactConfig, type RouteDeps } from './routes';

import { PtyManager } from '../main/pty';
import { readConfig, onConfigWritten } from '../main/config';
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
  const observability = new ObservabilityStore(ws, telemetry);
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
  let agentSpawner: ServerAgentSpawner | null = null;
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
      handoffJob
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
  const ptyToAgent = new Map<string, string>();
  const roster = new RosterStore(() => readConfig().harnessHome);
  let lastFloorState: string | null = null;
  registerWorkersIpc(ipcRegistry, {
    hive,
    roster,
    listWorkers: () => ({
      live: [],
      preserved: [],
      maxWorkers: Math.max(1, readConfig().maxConcurrentWorkers ?? 4)
    }),
    stopWorker: (workerId) => {
      const res = ptyManager.kill(workerId);
      agentSpawner?.teardown(workerId);
      return res;
    },
    // Same dedupe as the desktop app: an unchanged floor state writes no log line.
    onFloorState: (state) => {
      if (state === lastFloorState) return false;
      lastFloorState = state;
      return true;
    }
  });
  registerControlIpc(ipcRegistry, { host, control });
  registerWebOnlyIpc(ipcRegistry);
  registerConfigIpc(ipcRegistry, { present: redactConfig });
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
    host, ptyManager, hive, memory, knowledge, hookServer, ptyToAgent, fallbackOwner: ptyOwner
  });
  void agentSpawner.startBroker();
  registerPtyIpc(ipcRegistry, {
    ptyManager,
    hive,
    ptyToAgent,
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
  console.log(`  Open in browser: http://localhost:3000/?token=${apiToken}`);
  console.log();

  // ─── Graceful shutdown ────────────────────────────────────────────────
  const shutdown = async () => {
    console.log('\n[shutdown] Stopping...');
    office?.stop();
    agentSpawner?.stop();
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
