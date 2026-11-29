/**
 * Office Engine Boot & Lifecycle (`startOffice`).
 *
 * Extracted from `src/main/index.ts` (`bootstrapHiveServices`) so BOTH the
 * Electron main process and the standalone Node web server run the exact same
 * hive/router/hygiene/retention/telemetry/hook boot sequence.
 *
 * Ordered boot sequence (mapped from `src/main/index.ts` lines 740–900, ~2045, 7780–7941):
 *   1.  `beforeGate?.()` — Electron checks `acquireFloorAtBoot` (single floor per hive)
 *   2.  `hive.ensureHive()` — create `<harnessHome>/hive/` repo & directories
 *   3.  `hive.refreshGeneratedDocs()` — refresh PROTOCOL.md & COMMANDS.md
 *   4.  `hive.sweepHookWrappers()` — clean stale Windows hook wrappers
 *   5.  `hive.setRuntimeInfo({ version, packaged, appPath })`
 *   6.  `hive.setSharedBinDir(sharedBinDir)` (when provided)
 *   7.  `hive.repairAgyHooks()` (best-effort)
 *   8.  `hive.setSecretHelperPath(secretHelperPath)` (when provided)
 *   9.  `hive.setIntegrationsNow(integrationsNow)` (when provided)
 *  10.  `hive.setOrchestratorMaySpawn(cfg.orchestratorMaySpawn !== false)`
 *  11.  `hive.setTicketPrefix(cfg.ticketPrefix)`
 *  12.  `hive.appendLog({ kind: 'app-start', ... })`
 *  13.  `control.replaceAutoDeliveryPauses(cfg.autoDeliveryPausedAgents ?? [])`
 *  14.  `beforeRouter?.()` — Electron runs `captureBootGate()`, `markStoppedAtBoot()`, `codexDaemons.sweep()`
 *  15.  `hive.scanCommitsAtStart()` — commit any offline edits before router starts
 *  16.  `hive.setDemandWake(onDemandWake)` (when provided)
 *  17.  `hive.startRouter()` — start outbox → inbox delivery loop
 *  18.  `afterRouter?.()` — Electron: `startConnectionRequests()`
 *  19.  `startTaskHygiene(hive)` — archive old cards & cap board
 *  20.  `startRetention(() => ({ hiveRoot: hive.root(), harnessHome }))`
 *  21.  `startCodexSessionPrune(...)` (when `codexPrune` provided)
 *  22.  `beforeHooks?.()` — Electron: ephemeral watcher, broker, missions, arming, triggers, webhook observer
 *  23.  `hookServer.start()` + `hookServer.startHttp()`
 *  24.  `telemetry.start()` → `hive.setOtelEndpoint(endpoint)`
 *  25.  `refreshMemory?.()` or `memory.refresh()` — Electron waits for the login shell PATH
 *  26.  `afterMemory?.()` — Electron: `adoptArchiveSide`
 *  27.  `reflector?.start()` + `handoffJob?.start()`
 *  28.  `afterStart?.()` — Electron: `armAlwaysOnBeats()`
 *
 * Electron (`bootstrapHiveServices` in src/main/index.ts) and the web server (src/server/index.ts)
 * both call this. Keep the order: Electron behaviour depends on it.
 */
import type { OfficeHost } from '../../core/host';
import type { HiveManager } from '../hive';
import type { PtyManager } from '../pty';
import type { ControlRegistry } from '../control';
import type { CircuitBreaker } from '../breaker';
import type { TelemetryCollector } from '../telemetry';
import type { HookServer } from '../../core/hookServer';
import type { MemoryManager } from '../memory';
import type { KnowledgeManager } from '../knowledge';
import type { PersistStore } from '../db';
import type { MemoryReflector } from '../reflect';
import type { HandoffJob } from '../handoffJob';
import { startTaskHygiene, stopTaskHygiene } from '../taskHygiene';
import { startRoamer } from '../roamer';
import { startRetention, stopRetention } from '../retention';
import { startCodexSessionPrune, stopCodexSessionPrune } from '../codexSessionPrune';

export interface OfficeDeps {
  hive: HiveManager;
  ptyManager: PtyManager;
  control: ControlRegistry;
  breaker: CircuitBreaker;
  telemetry: TelemetryCollector;
  hookServer: HookServer;
  memory: MemoryManager;
  knowledge: KnowledgeManager;
  db: PersistStore;
  reflector?: MemoryReflector;
  handoffJob?: HandoffJob;
  appPath?: string;
  sharedBinDir?: string;
  secretHelperPath?: string;
  integrationsNow?: Parameters<HiveManager['setIntegrationsNow']>[0];
  onDemandWake?: (agentId: string) => void;
  /** Return false to abort boot (e.g. Electron floor lock held by another window). */
  beforeGate?: () => boolean;
  /** Runs after control pauses are loaded and before `scanCommitsAtStart` / `startRouter`. */
  beforeRouter?: () => void;
  /** Optional Codex session prune wiring. */
  codexPrune?: Parameters<typeof startCodexSessionPrune>[0];
  /** Runs right after `startRouter()` (Electron: `startConnectionRequests`). */
  afterRouter?: () => void;
  /** Runs after retention/prune and before the hook server starts (Electron: ephemeral
   *  watcher, integration broker, missions, automation arming, webhook observer). */
  beforeHooks?: () => void;
  /** Replaces the default `memory.refresh()` (Electron waits for the login shell's PATH). */
  refreshMemory?: () => void;
  /** Runs after the memory refresh and before the reflector starts (Electron: archive side). */
  afterMemory?: () => void;
  /** Runs at the very end of boot (Electron: always-on beats). */
  afterStart?: () => void;
  /** Extra cleanup on `stop()`. */
  onStop?: () => void;
}

export interface OfficeHandle {
  readonly started: boolean;
  stop(): void;
}

export function startOffice(host: OfficeHost, deps: OfficeDeps): OfficeHandle {
  const { hive, control, telemetry, hookServer, memory, reflector, handoffJob } = deps;

  if (!hive.enabled()) {
    return { started: false, stop: () => undefined };
  }
  if (deps.beforeGate && !deps.beforeGate()) {
    return { started: false, stop: () => undefined };
  }

  const cfg = host.readConfig();

  hive.ensureHive();
  hive.refreshGeneratedDocs();
  hive.sweepHookWrappers();
  hive.setRuntimeInfo({
    version: host.version,
    packaged: host.packaged,
    appPath: deps.appPath ?? process.cwd()
  });
  if (deps.sharedBinDir) hive.setSharedBinDir(deps.sharedBinDir);
  try { hive.repairAgyHooks(); } catch { /* best-effort */ }
  if (deps.secretHelperPath) hive.setSecretHelperPath(deps.secretHelperPath);
  if (deps.integrationsNow) hive.setIntegrationsNow(deps.integrationsNow);

  hive.setOrchestratorMaySpawn(cfg.orchestratorMaySpawn !== false);
  hive.setTicketPrefix(cfg.ticketPrefix);
  hive.appendLog({
    kind: 'app-start',
    version: host.version,
    packaged: host.packaged,
    appPath: deps.appPath ?? process.cwd(),
    exePath: process.execPath,
    electron: process.versions.electron,
    platform: process.platform
  });

  control.replaceAutoDeliveryPauses(cfg.autoDeliveryPausedAgents ?? []);

  deps.beforeRouter?.();

  hive.scanCommitsAtStart();
  if (deps.onDemandWake) hive.setDemandWake(deps.onDemandWake);
  hive.startRouter();
  deps.afterRouter?.();

  startTaskHygiene(hive);
  startRetention(() => ({ hiveRoot: hive.root(), harnessHome: host.readConfig().harnessHome ?? null }));
  // The Roamer (2026-11-29): idle agents occasionally goof around with a
  // coworker, in character, metered against a small daily token budget on
  // the god provider. Off unless config.roamerEnabled; the beat reads the
  // config fresh every time, so the Settings toggle needs no restart.
  const stopRoamer = startRoamer({
    registry: () => hive.registry(),
    send: (partial, from) => { hive.send(partial, from); },
    appendLog: (entry) => hive.appendLog(entry),
    readConfig: () => host.readConfig(),
    harnessHome: () => host.readConfig().harnessHome ?? null
  });
  if (deps.codexPrune) startCodexSessionPrune(deps.codexPrune);

  deps.beforeHooks?.();

  hookServer.start();
  void hookServer.startHttp().then((ep) => {
    if (!ep) console.error('[hive] hook http listener did not bind; Claude agents keep command hooks');
  });

  // Idempotent: a collector the host already bound returns its endpoint.
  void telemetry.start().then((r) => {
    if (r.ok && r.endpoint) { hive.setOtelEndpoint(r.endpoint); console.log('[telemetry] collector listening', r.endpoint); }
    else console.error('[telemetry] collector failed to start:', r.error);
  });

  if (deps.refreshMemory) deps.refreshMemory();
  else void memory.refresh();
  deps.afterMemory?.();
  reflector?.start();
  handoffJob?.start();

  deps.afterStart?.();

  let stopped = false;
  return {
    started: true,
    stop() {
      if (stopped) return;
      stopped = true;
      try { hive.stopRouter(); } catch { /* best-effort */ }
      try { stopTaskHygiene(); } catch { /* best-effort */ }
      try { stopRoamer(); } catch { /* best-effort */ }
      try { stopRetention(); } catch { /* best-effort */ }
      try { stopCodexSessionPrune(); } catch { /* best-effort */ }
      try { reflector?.stop(); } catch { /* best-effort */ }
      try { handoffJob?.stop(); } catch { /* best-effort */ }
      try { deps.onStop?.(); } catch { /* best-effort */ }
    }
  };
}
