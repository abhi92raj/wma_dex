/**
 * Shared IPC handlers for all `hive:*` channels (41 channels).
 * Registered by BOTH Electron main (`ipcMain`) and the web server (`IpcRegistry`).
 */
import type { IpcLike } from '../../core/ipcLike';
import type { HiveManager, HiveMessage, HiveTask, HumanQAChange, HumanQARef } from '../hive';
import type { MemoryManager } from '../memory';
import type { TelemetryCollector } from '../telemetry';
import type { HookServer } from '../../core/hookServer';
import type { CircuitBreaker } from '../breaker';
import { readAgentUsage, readContextTokens } from '../transcript';

export interface HiveIpcDeps {
  hive: HiveManager;
  memory: MemoryManager;
  telemetry: TelemetryCollector;
  hookServer: HookServer;
  breaker: CircuitBreaker;
  wakeAgent?: (id: string) => Promise<void>;
  onSend?: (msg: HiveMessage, sender: string) => void;
  endedAgentsSnapshot?: () => unknown[];
  archivedAtBoot?: () => unknown;
  heldAtBoot?: () => unknown;
  historyPage?: (req: unknown) => unknown;
  wakeText?: (id: string) => string | null;
  wakeUnconfirmed?: (id: string) => string[];
  wakeRetry?: (id: string) => string[];
  switchClearGate?: (id: string) => 'go' | 'hold' | 'drop';
  codexSizeClearText?: (id: string) => string | null;
}

export function registerHiveIpc(ipc: IpcLike, deps: HiveIpcDeps): void {
  const { hive, memory, telemetry, hookServer, breaker } = deps;

  ipc.handle('hive:registry', () => hive.registry());

  ipc.handle('hive:renameAgent', (_evt, id: unknown, name: unknown) => {
    if (typeof id !== 'string' || typeof name !== 'string') return { ok: false, error: 'Invalid rename request' };
    return hive.renameAgent(id, name);
  });

  ipc.handle('hive:setAgentHold', (_evt, id: unknown, hold: unknown) => {
    if (typeof id !== 'string' || typeof hold !== 'boolean') return { ok: false, error: 'Invalid hold request' };
    return hive.setAgentHold(id, hold);
  });

  ipc.handle('hive:wake', async (_evt, id: unknown) => {
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid id' };
    if (!deps.wakeAgent) return { ok: false, error: 'wake not wired' };
    try {
      await deps.wakeAgent(id);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipc.handle('hive:board', () => hive.board());
  ipc.handle('hive:tasks', () => hive.tasks());
  ipc.handle('hive:tasksSince', (_evt, since: unknown) => hive.tasksSince(typeof since === 'string' ? since : ''));
  ipc.handle('hive:ticketPrefix', () => hive.ticketMeta(hive.tasks()).prefix);
  ipc.handle('hive:tasksArchive', () => hive.tasksArchive());
  ipc.handle('hive:log', (_evt, n: unknown) => hive.logTail(typeof n === 'number' ? n : 200));
  ipc.handle('hive:memory', (_evt, id: unknown) => (typeof id === 'string' ? hive.memory(id) : ''));
  ipc.handle('hive:inbox', (_evt, id: unknown) => (typeof id === 'string' ? hive.inbox(id) : []));
  ipc.handle('hive:inboxPath', (_evt, id: unknown) => (typeof id === 'string' ? hive.inboxPath(id) : null));
  ipc.handle('hive:messages', (_evt, opts: unknown) =>
    hive.voiceMessages(opts && typeof opts === 'object' ? (opts as Parameters<typeof hive.voiceMessages>[0]) : {}));

  ipc.handle('hive:send', (_evt, partial: Partial<HiveMessage>, from: unknown) => {
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    const sender = typeof from === 'string' ? from : 'system';
    const msg = hive.send(partial ?? {}, sender);
    deps.onSend?.(msg, sender);
    return { ok: true, message: msg };
  });

  ipc.handle('hive:addTask', (_evt, task: unknown) => {
    if (!task || typeof task !== 'object' || Array.isArray(task) || typeof (task as { id?: unknown }).id !== 'string') {
      return { ok: false, error: 'invalid task' };
    }
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    return { ok: hive.addTask(task as HiveTask) };
  });

  ipc.handle('hive:patchTask', (_evt, id: unknown, patch: unknown) => {
    if (typeof id !== 'string' || !id || !patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return { ok: false, error: 'invalid task patch' };
    }
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    return { ok: hive.patchTask(id, patch as Partial<Omit<HiveTask, 'id'>>) };
  });

  ipc.handle('hive:patchTasks', (_evt, patches: unknown) => {
    if (!Array.isArray(patches)) return { ok: false, applied: [], error: 'invalid task patches' };
    if (!hive.enabled()) return { ok: false, applied: [], error: 'hive disabled (no harnessHome)' };
    const list = patches.filter((p): p is { id: string; patch: Partial<Omit<HiveTask, 'id'>> } =>
      !!p && typeof p === 'object' && typeof (p as { id?: unknown }).id === 'string'
      && !!(p as { patch?: unknown }).patch && typeof (p as { patch?: unknown }).patch === 'object');
    return { ok: true, applied: hive.patchTasks(list) };
  });

  ipc.handle('hive:answerQuestion', (_evt, taskId: unknown, ref: unknown, change: unknown) => {
    if (typeof taskId !== 'string' || !taskId) return { ok: false, error: 'invalid task id' };
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    const [r] = hive.answerQuestions([{ taskId, ref: ref as HumanQARef, change: change as HumanQAChange }]);
    return r?.ok ? { ok: true } : { ok: false, error: r?.error ?? 'invalid' };
  });

  ipc.handle('hive:answerQuestions', (_evt, items: unknown) => {
    if (!Array.isArray(items)) return { ok: false, applied: [], error: 'invalid answers' };
    if (!hive.enabled()) return { ok: false, applied: [], error: 'hive disabled (no harnessHome)' };
    const results = hive.answerQuestions(items as Array<{ taskId: string; ref: HumanQARef; change: HumanQAChange }>);
    const failed = results.find((r) => !r.ok);
    return {
      ok: !failed,
      applied: results.filter((r) => r.ok).map((r) => r.taskId),
      ...(failed ? { error: failed.error ?? 'invalid' } : {})
    };
  });

  ipc.handle('hive:deleteTask', (_evt, id: unknown) => {
    if (typeof id !== 'string' || !id) return { ok: false, error: 'invalid task id' };
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    return { ok: hive.deleteTask(id) };
  });

  ipc.handle('hive:setArchived', (_evt, id: unknown, archived: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'invalid id' };
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    hive.setArchived(id, archived === true);
    return { ok: true };
  });

  ipc.handle('hive:patchAgentRole', (_evt, id: unknown, role: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'invalid id' };
    if (typeof role !== 'string') return { ok: false, error: 'invalid role' };
    if (!hive.enabled()) return { ok: false, error: 'hive disabled (no harnessHome)' };
    return hive.patchAgentRole(id, role);
  });

  ipc.handle('hive:archivedAtBoot', () => (deps.archivedAtBoot ? deps.archivedAtBoot() : {}));
  ipc.handle('hive:heldAtBoot', () => (deps.heldAtBoot ? deps.heldAtBoot() : []));
  ipc.handle('hive:endedAgents', () => (deps.endedAgentsSnapshot ? deps.endedAgentsSnapshot() : []));
  ipc.handle('hive:takeDegraded', () => hive.takeDegraded());
  ipc.handle('hive:history', (_evt, req: unknown) => (deps.historyPage ? deps.historyPage(req) : { items: [], hasMore: false }));
  ipc.handle('hive:agentUsage', (_evt, cwd: unknown) => (typeof cwd === 'string' ? readAgentUsage(cwd) : null));

  ipc.handle('hive:agentContext', (_evt, agentId: unknown) => {
    if (typeof agentId !== 'string') return null;
    const tp = hookServer.transcriptPath(agentId);
    if (!tp) return null;
    return readContextTokens(tp) ?? 0;
  });

  ipc.handle('hive:agentContextLimit', (_evt, agentId: unknown) =>
    (typeof agentId === 'string' ? hookServer.contextFor(agentId)?.limit ?? null : null));

  ipc.handle('hive:agentDirectory', () => {
    if (!hive.enabled()) return { godId: null, agents: [] };
    const reg = hive.registry();
    const snap = telemetry.snapshot();
    const usageById = new Map(snap.usage.map((u) => [u.agentId, u]));
    const now = Date.now();
    const agents = Object.entries(reg.agents).map(([id, a]) => {
      const u = usageById.get(id);
      const spans = snap.spans[id] ?? [];
      const tokens = u ? u.input + u.output + u.cacheRead + u.cacheCreation : 0;
      const ctx = hookServer.contextFor(id);
      return {
        id,
        name: a.name,
        role: a.role ?? (a.isGod ? 'orchestrator' : 'agent'),
        provider: a.provider ?? 'claude',
        model: u?.model ?? null,
        status: a.status ?? 'idle',
        cwd: a.cwd ?? null,
        cwdValid: a.cwdValid ?? null,
        archived: !!a.archived,
        isGod: !!a.isGod,
        isAssistant: !!a.isAssistant,
        sessionId: a.sessionId ?? null,
        hasMemory: hive.hasMemory(id),
        inboxBacklog: hive.inboxBacklog(id),
        breaker: breaker.levelFor(id),
        tokens,
        usd: u ? Number(u.usd.toFixed(4)) : 0,
        lastTool: spans.length ? spans[spans.length - 1].tool : null,
        lastActiveSecAgo: u ? Math.round((now - u.ts) / 1000) : null,
        contextTokens: ctx?.tokens ?? null,
        contextLimit: ctx?.limit ?? null,
        contextPct: ctx && ctx.limit > 0 ? Math.round((ctx.tokens / ctx.limit) * 100) : null
      };
    });
    return { godId: reg.godId, agents };
  });

  ipc.handle('hive:memoryStatus', () => memory.refresh());
  ipc.handle('hive:searchMemory', (_evt, query: unknown, wing: unknown) => {
    if (typeof query !== 'string' || !query.trim()) return { ok: false, output: '', error: 'empty query' };
    return memory.search(query, { wing: typeof wing === 'string' ? wing : undefined });
  });
  ipc.handle('hive:memoryWakeUp', (_evt, wing: unknown) => memory.wakeUp(typeof wing === 'string' ? wing : undefined));
  ipc.handle('hive:mineNow', () => { memory.mineNow(); return { ok: true }; });

  ipc.handle('hive:wakeText', (_evt, id: unknown) => (typeof id === 'string' && deps.wakeText ? deps.wakeText(id) : null));
  ipc.handle('hive:wakeUnconfirmed', (_evt, id: unknown) => (typeof id === 'string' && deps.wakeUnconfirmed ? deps.wakeUnconfirmed(id) : []));
  ipc.handle('hive:wakeRetry', (_evt, id: unknown) => (typeof id === 'string' && deps.wakeRetry ? deps.wakeRetry(id) : []));
  ipc.handle('hive:switchClearGate', (_evt, id: unknown) => (typeof id === 'string' && deps.switchClearGate ? deps.switchClearGate(id) : 'drop'));
  ipc.handle('hive:codexSizeClearText', (_evt, id: unknown) => (typeof id === 'string' && deps.codexSizeClearText ? deps.codexSizeClearText(id) : null));
}
