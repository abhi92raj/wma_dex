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
import { ensureSecretsReady, loadOrCreateApiToken } from './serverPaths';
import { isLoopbackHost } from './security';

import { HttpApi } from './httpApi';
import { MdWebSocketServer } from './wsServer';
import { createWebHost } from './webHost';
import { registerAllRoutes, type RouteDeps } from './routes';

import { PtyManager } from '../main/pty';
import { readConfig } from '../main/config';
import { HiveManager } from '../main/hive';
import { HookServer } from '../core/hookServer';
import { MemoryManager } from '../main/memory';
import { KnowledgeManager } from '../main/knowledge';
import { PersistStore } from '../main/db';
import { type HookSink } from '../main/hookSink';
import { CircuitBreaker } from '../main/breaker';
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

  // ─── 8. Hook server ──────────────────────────────────────────────────
  const hookSink: HookSink = ws.hookSink();
  const breaker = new CircuitBreaker(() => {
    const c = readConfig();
    return { ...(c.circuitBreaker ?? {}), costCapUsd: c.costCapUsd, agentTokenCaps: c.agentTokenCaps };
  });
  const hookServer = new HookServer(
    hive,
    () => hookSink,
    () => readConfig(),
    undefined, // control registry (TODO: wire later)
    breaker
  );
  hookServer.start();
  await hookServer.startHttp();
  console.log('[boot] Hook server started (socket + HTTP)');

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
  ptyManager.setExitHandler((id, exitCode, info) => {
    ws.broadcast(`pty:exit:${id}`, info ?? { exitCode });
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
  } else {
    console.warn(`[boot] Telemetry collector failed to start: ${telStart.error}`);
  }

  // ─── 11. Register API routes ──────────────────────────────────────────
  const deps: RouteDeps = { api, ws, ptyManager, ptyOwner, scrollback, hive, hookServer, memory, knowledge, db, telemetry, observability };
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
