/**
 * API route registration — agents, config, hive, git, filesystem.
 *
 * Each function registers a group of routes on the HttpApi and wires them
 * to the existing main-process modules. This file is the bridge between
 * the REST/WS surface and the unchanged backend logic.
 */
import type { HttpApi } from './httpApi';
import type { MdWebSocketServer } from './wsServer';
import type { PtyManager } from '../main/pty';
import type { HiveManager } from '../main/hive';
import type { HookServer } from '../core/hookServer';
import { readConfig, writeConfig, ensureHarnessHome, type HarnessConfig } from '../main/config';
import type { MemoryManager } from '../main/memory';
import type { KnowledgeManager } from '../main/knowledge';
import type { PersistStore } from '../main/db';
import type { TelemetryCollector } from '../main/telemetry';
import type { ObservabilityStore, ObservabilityKind } from './observability';
import type { ScrollbackBuffer } from './scrollback';
import { listAgentTemplates, saveAgentTemplate, deleteAgentTemplate, type AgentTemplate } from './agentTemplates';
import { buildOrchestrationGraph, retryHiveTask, resolveTaskApproval, requestTaskApproval } from './orchestration';
import { ENGINE_NAME, ENGINE_MONOGRAM } from '../shared/engine';
import modelCatalog from '../shared/modelCatalog.json';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { samePath } from '../main/floorLock';
import { isAbsolute, resolve } from 'node:path';
import { expandTilde } from '../main/fs';

/** All the backend singletons the routes need. */
export interface RouteDeps {
  api: HttpApi;
  ws: MdWebSocketServer;
  ptyManager: PtyManager;
  ptyOwner: import('../core/host').PtyOwner;
  scrollback: ScrollbackBuffer;
  hive: HiveManager;
  hookServer: HookServer;
  memory: MemoryManager;
  knowledge: KnowledgeManager;
  db: PersistStore;
  telemetry: TelemetryCollector;
  observability: ObservabilityStore;
  onHarnessHomeReady?: () => void;
  /** Whether the office engine is running, on which home, and why it was refused (floor lock). */
  officeStatus?: () => { running: boolean; home: string | null; refused: string | null };
}

/**
 * The desktop app never switches hives while it runs (it writes the new home and relaunches).
 * The server does the same: while an office runs on one home, a different home is refused, so
 * the running router never starts working against another folder mid-run.
 */
function homeChangeRefusal(deps: RouteDeps, nextHome: unknown): string | null {
  const st = deps.officeStatus?.();
  if (!st?.running || !st.home || typeof nextHome !== 'string') return null;
  if (samePath(st.home, nextHome)) return null;
  return `The office is running on ${st.home}. Stop the server, then choose the new folder.`;
}

// ─── Config routes ──────────────────────────────────────────────────────────

/**
 * The config as the browser may see it: secrets replaced by "is it set" flags. Used for
 * GET /api/config AND every config:changed broadcast (never send the raw config to a tab).
 */
export function redactConfig(cfg: HarnessConfig): Record<string, unknown> {
  const { slackBotToken, slackAppToken, slackSigningSecret, webhookSecret, ...safe } = cfg as any;
  return {
    ...safe,
    hasSlackBotToken: !!slackBotToken,
    hasSlackAppToken: !!slackAppToken,
    hasSlackSigningSecret: !!slackSigningSecret,
    hasWebhookSecret: !!webhookSecret
  };
}

export function registerConfigRoutes(deps: RouteDeps): void {
  const { api } = deps;

  api.get('/api/config', async () => redactConfig(readConfig()));

  api.patch('/api/config', async (_req, res, _params, body) => {
    const patch = { ...(body as Record<string, unknown>) } as Partial<HarnessConfig> & Record<string, unknown>;
    // A tab may send back the redacted config it was given: its "is it set" flags are not settings.
    for (const k of ['hasSlackBotToken', 'hasSlackAppToken', 'hasSlackSigningSecret', 'hasWebhookSecret']) delete patch[k];
    if (patch && 'harnessHome' in patch) {
      if (typeof patch.harnessHome === 'string' && patch.harnessHome.trim()) {
        const expanded = expandTilde(patch.harnessHome);
        if (!isAbsolute(expanded)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Home folder must be an absolute path.' }));
          return;
        }
        patch.harnessHome = resolve(expanded);
      }
      const refusal = homeChangeRefusal(deps, patch.harnessHome);
      if (refusal) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: refusal }));
        return;
      }
    }
    writeConfig(patch);
    return { ok: true };
  });

  api.post('/api/config/harness-home', async (_req, _res, _params, body) => {
    const { path } = body as { path: string };
    if (typeof path !== 'string' || !path.trim()) return { ok: false, error: 'Choose a home folder.' };
    const expanded = expandTilde(path);
    if (!isAbsolute(expanded)) return { ok: false, error: 'Home folder must be an absolute path.' };
    const normalizedPath = resolve(expanded);
    const refusal = homeChangeRefusal(deps, normalizedPath);
    if (refusal) return { ok: false, error: refusal, office: deps.officeStatus?.() };
    const result = ensureHarnessHome(normalizedPath);
    if (result.ok) {
      writeConfig({ harnessHome: normalizedPath });
      deps.onHarnessHomeReady?.();
      }
    return { ...result, office: deps.officeStatus?.() };
  });

  api.get('/api/office/status', async () => {
    return deps.officeStatus?.() ?? { running: false, home: null, refused: null };
  });

  api.post('/api/config/folder-state', async (_req, _res, _params, body) => {
    const { path } = body as { path: string };
    if (!path || !existsSync(path)) return { exists: false, empty: true };
    try {
      const st = statSync(path);
      if (!st.isDirectory()) return null;
      const entries = readdirSync(path);
      return { exists: true, empty: entries.length === 0 };
    } catch {
      return null;
    }
  });

  api.get('/api/providers', async () => ({
    names: ENGINE_NAME,
    monograms: ENGINE_MONOGRAM,
    catalog: modelCatalog.providers
  }));
}

// ─── PTY / Agent routes ─────────────────────────────────────────────────────

export function registerPtyRoutes(deps: RouteDeps): void {
  const { api, ptyManager, ws } = deps;

  api.get('/api/pty/list', async () => {
    return ptyManager.list();
  });

  api.post('/api/pty/write', async (_req, _res, _params, body) => {
    const { id, data } = body as { id: string; data: string };
    return ptyManager.write(id, data);
  });

  api.post('/api/pty/resize', async (_req, _res, _params, body) => {
    const { id, cols, rows } = body as { id: string; cols: number; rows: number };
    return ptyManager.resize(id, cols, rows);
  });

  api.post('/api/pty/kill', async (_req, _res, _params, body) => {
    const { id } = body as { id: string };
    return ptyManager.kill(id);
  });

  api.post('/api/pty/spawn', async (_req, _res, _params, body) => {
    const opts = body as { id: string; cwd: string; command: string; args?: string[]; cols?: number; rows?: number; env?: Record<string, string> };
    const res = ptyManager.spawn(opts, deps.ptyOwner);
    deps.observability.record({
      kind: res.ok ? 'terminal' : 'error',
      source: 'recorded',
      agentId: opts.id,
      summary: res.ok ? `Spawned terminal ${opts.id} (${opts.command})` : `Failed to spawn ${opts.id}: ${res.error}`,
      details: { cwd: opts.cwd, command: opts.command, ok: res.ok, error: res.error }
    });
    return res;
  });

  api.post('/api/pty/redraw', async (_req, _res, _params, body) => {
    const { id } = body as { id: string };
    return ptyManager.redraw(id);
  });

  api.get('/api/pty/:id/scrollback', async (_req, _res, params) => {
    return deps.scrollback.get(params.id);
  });
}

// ─── Hive routes ────────────────────────────────────────────────────────────

export function registerHiveRoutes(deps: RouteDeps): void {
  const { api, hive } = deps;

  api.get('/api/hive/registry', async () => {
    return hive.registry();
  });

  api.get('/api/hive/tasks', async () => {
    return hive.tasks();
  });

  api.get('/api/hive/board', async () => {
    return hive.board();
  });

  api.get('/api/hive/log', async (_req, _res, params) => {
    const limit = parseInt(params.limit || '200', 10);
    return hive.logTail(limit);
  });

  api.get('/api/hive/messages/:agentId', async (_req, _res, params) => {
    return hive.inbox(params.agentId);
  });

  api.get('/api/hive/memory/:agentId', async (_req, _res, params) => {
    return hive.memory(params.agentId);
  });

  api.post('/api/hive/dispatch', async (_req, _res, _params, body) => {
    const { text, to, subject, from } = body as { text: string; to?: string; subject?: string; from?: string };
    const msg = hive.send({ to: to ?? 'god', body: text, subject: subject ?? text.slice(0, 80), act: 'request' }, from ?? 'human');
    deps.observability.record({
      kind: 'communication',
      source: 'recorded',
      agentId: msg.from,
      summary: `${msg.from} -> ${msg.to}: ${msg.subject}`,
      details: { id: msg.id, from: msg.from, to: msg.to, act: msg.act, subject: msg.subject }
    });
    return msg;
  });

  api.post('/api/hive/task', async (_req, _res, _params, body) => {
    const task = body as any;
    const ok = hive.addTask(task);
    if (ok) {
      deps.observability.record({
        kind: 'task',
        source: 'recorded',
        agentId: task?.assignee,
        taskId: task?.id,
        summary: `Task created: ${task?.title ?? task?.id}`,
        details: { task }
      });
    }
    return ok;
  });

  api.patch('/api/hive/task/:taskId', async (_req, _res, params, body) => {
    const patch = body as any;
    const ok = hive.patchTask(params.taskId, patch);
    if (ok) {
      deps.observability.record({
        kind: patch?.status === 'failed' ? 'error' : 'task',
        source: 'recorded',
        agentId: patch?.assignee,
        taskId: params.taskId,
        summary: `Task updated (${params.taskId}): ${JSON.stringify(patch)}`,
        details: { patch }
      });
    }
    return ok;
  });

  api.delete('/api/hive/task/:taskId', async (_req, _res, params) => {
    return { ok: hive.deleteTask(params.taskId) };
  });

  api.post('/api/hive/agent/:agentId/role', async (_req, _res, params, body) => {
    const { role } = body as { role: string };
    return hive.patchAgentRole(params.agentId, role);
  });

  api.post('/api/hive/agent/:agentId/rename', async (_req, _res, params, body) => {
    const { name } = body as { name: string };
    return hive.renameAgent(params.agentId, name);
  });

  api.post('/api/hive/agent/:agentId/hold', async (_req, _res, params, body) => {
    const { hold } = body as { hold: boolean };
    return hive.setAgentHold(params.agentId, hold);
  });
}

// ─── Memory routes ──────────────────────────────────────────────────────────

export function registerMemoryRoutes(deps: RouteDeps): void {
  const { api, memory } = deps;

  api.get('/api/memory/status', async () => {
    return memory.status();
  });

  api.post('/api/memory/search', async (_req, _res, _params, body) => {
    const { query, limit, wing } = body as { query: string; limit?: number; wing?: string };
    return memory.search(query, { results: limit, wing });
  });
}

// ─── Knowledge routes ───────────────────────────────────────────────────────

export function registerKnowledgeRoutes(deps: RouteDeps): void {
  const { api, knowledge } = deps;

  api.get('/api/knowledge/status', async () => {
    return knowledge.status();
  });

  api.post('/api/knowledge/search', async (_req, _res, _params, body) => {
    const { query, limit, agentId } = body as { query: string; limit?: number; agentId?: string };
    const hits = knowledge.search(query, limit);
    deps.observability.record({
      kind: 'knowledge',
      source: 'recorded',
      agentId,
      summary: `Knowledge search "${query}" (${hits.length} hits)`,
      details: { query, hitCount: hits.length, docIds: hits.map((h) => h.docId) }
    });
    return hits;
  });

  api.get('/api/knowledge/docs', async () => {
    return knowledge.list();
  });

  api.post('/api/knowledge/ingest-text', async (_req, _res, _params, body) => {
    const { text, title, tags } = body as { text: string; title?: string; tags?: string[] };
    return knowledge.ingestText(text, { title, tags });
  });

  api.post('/api/knowledge/ingest-file', async (_req, _res, _params, body) => {
    const { srcPath, title, tags, caption } = body as { srcPath: string; title?: string; tags?: string[]; caption?: string };
    return knowledge.ingestFile(srcPath, { title, tags, caption });
  });

  api.delete('/api/knowledge/doc/:docId', async (_req, _res, params) => {
    return { ok: knowledge.remove(params.docId) };
  });
}

// ─── Telemetry routes ───────────────────────────────────────────────────────

export function registerTelemetryRoutes(deps: RouteDeps): void {
  const { api, telemetry } = deps;

  api.get('/api/telemetry/snapshot', async () => {
    return telemetry.snapshot();
  });

  api.get('/api/telemetry/spans/:agentId', async (_req, _res, params) => {
    return telemetry.getSpans(params.agentId);
  });
}

// ─── Observability routes ───────────────────────────────────────────────────

export function registerObservabilityRoutes(deps: RouteDeps): void {
  const { api, observability } = deps;

  api.get('/api/observability/activity', async (_req, _res, params) => {
    return observability.queryActivity({
      agentId: params.agentId,
      kind: params.kind as ObservabilityKind | undefined,
      taskId: params.taskId,
      q: params.q,
      limit: params.limit ? parseInt(params.limit, 10) : 100
    });
  });

  api.get('/api/observability/tasks/:taskId/trace', async (_req, _res, params) => {
    return observability.traceTask(params.taskId);
  });

  api.get('/api/observability/communications', async (_req, _res, params) => {
    return observability.communications(params.limit ? parseInt(params.limit, 10) : 100);
  });

  api.get('/api/observability/failures', async (_req, _res, params) => {
    return observability.failures(params.limit ? parseInt(params.limit, 10) : 100);
  });

  api.get('/api/observability/usage', async () => {
    return observability.usageSummary();
  });
}

// ─── Agent Templates & Orchestration routes ─────────────────────────────────

export function registerOrchestrationRoutes(deps: RouteDeps): void {
  const { api, hive, observability } = deps;

  api.get('/api/agents/templates', async () => {
    return listAgentTemplates();
  });

  api.post('/api/agents/templates', async (_req, _res, _params, body) => {
    return saveAgentTemplate(body as AgentTemplate);
  });

  api.delete('/api/agents/templates/:id', async (_req, _res, params) => {
    return { ok: deleteAgentTemplate(params.id) };
  });

  api.get('/api/orchestration/graph', async () => {
    return buildOrchestrationGraph(hive);
  });

  api.post('/api/orchestration/task/:taskId/retry', async (_req, _res, params, body) => {
    const maxRetries = (body as { maxRetries?: number } | null)?.maxRetries ?? 2;
    const res = retryHiveTask(hive, params.taskId, maxRetries);
    if (res.ok) {
      observability.record({
        kind: 'task',
        source: 'recorded',
        taskId: params.taskId,
        summary: `Task ${params.taskId} retried (attempt ${res.retries})`,
        details: { retries: res.retries }
      });
    }
    return res;
  });

  // Hold a task for the person's OK (D6): blocked + an Ask me question with Approve / Reject.
  api.post('/api/orchestration/task/:taskId/request-approval', async (_req, _res, params) => {
    const res = requestTaskApproval(hive, params.taskId);
    if (res.ok) {
      observability.record({ kind: 'task', source: 'recorded', taskId: params.taskId, summary: `Task ${params.taskId} is waiting for approval` });
    }
    return res;
  });

  api.post('/api/orchestration/task/:taskId/approval', async (_req, _res, params, body) => {
    const { approved, note } = (body ?? {}) as { approved?: unknown; note?: unknown };
    if (typeof approved !== 'boolean') return { ok: false, error: 'approved must be true or false' };
    const res = resolveTaskApproval(hive, params.taskId, approved, typeof note === 'string' && note.trim() ? note.trim() : undefined);
    if (res.ok) {
      observability.record({
        kind: 'task',
        source: 'recorded',
        taskId: params.taskId,
        summary: `Task ${params.taskId} ${approved ? 'approved' : 'rejected'}${note ? `: ${note}` : ''}`,
        details: { approved, note }
      });
    }
    return res;
  });
}

// ─── Git routes ─────────────────────────────────────────────────────────────

export function registerGitRoutes(deps: RouteDeps): void {
  const { api } = deps;
  // Lazily import git functions to avoid loading them before paths are set
  let git: typeof import('../main/git') | null = null;
  const getGit = async () => {
    if (!git) git = await import('../main/git');
    return git;
  };

  api.post('/api/git/status', async (_req, _res, _params, body) => {
    const { root } = body as { root: string };
    const g = await getGit();
    return g.getStatus(root);
  });

  api.post('/api/git/log', async (_req, _res, _params, body) => {
    const { root, count } = body as { root: string; count?: number };
    const g = await getGit();
    return g.getLog(root, count ?? 50);
  });

  api.post('/api/git/branches', async (_req, _res, _params, body) => {
    const { root } = body as { root: string };
    const g = await getGit();
    return g.getBranches(root);
  });

  api.post('/api/git/diff', async (_req, _res, _params, body) => {
    const { root, path } = body as { root: string; path: string };
    const g = await getGit();
    return g.getDiff(root, path);
  });
}

// ─── Filesystem routes ──────────────────────────────────────────────────────

export function registerFsRoutes(deps: RouteDeps): void {
  const { api } = deps;
  let fs: typeof import('../main/fs') | null = null;
  const getFs = async () => {
    if (!fs) fs = await import('../main/fs');
    return fs;
  };

  api.post('/api/fs/list', async (_req, _res, _params, body) => {
    const { root, rel } = body as { root: string; rel?: string };
    const f = await getFs();
    return f.listDir(root, rel ?? '');
  });

  api.post('/api/fs/read', async (_req, _res, _params, body) => {
    const { root, rel } = body as { root: string; rel: string };
    const f = await getFs();
    return f.readFileText(root, rel);
  });

  api.post('/api/fs/write', async (_req, _res, _params, body) => {
    const { root, rel, content } = body as { root: string; rel: string; content: string };
    const f = await getFs();
    return f.writeFileText(root, rel, content);
  });

  api.post('/api/fs/search', async (_req, _res, _params, body) => {
    const { root, query, options } = body as { root: string; query: string; options?: any };
    const f = await getFs();
    return f.searchInRoot(root, query, options);
  });
}

// ─── Database routes ────────────────────────────────────────────────────────

export function registerDbRoutes(deps: RouteDeps): void {
  const { api, db } = deps;

  api.get('/api/db/command-history', async (_req, _res, params) => {
    const agentId = params.agentId;
    const limit = parseInt(params.limit || '50', 10);
    return db.listHistory(agentId, limit);
  });

  api.post('/api/db/command-history', async (_req, _res, _params, body) => {
    const { agentId, cwd, text } = body as { agentId: string; cwd?: string; text: string };
    db.addHistory({ agentId, cwd: cwd ?? null, text });
    return { ok: true };
  });
}

// ─── Register all routes ────────────────────────────────────────────────────

export function registerAllRoutes(deps: RouteDeps): void {
  registerConfigRoutes(deps);
  registerPtyRoutes(deps);
  registerHiveRoutes(deps);
  registerMemoryRoutes(deps);
  registerKnowledgeRoutes(deps);
  registerTelemetryRoutes(deps);
  registerObservabilityRoutes(deps);
  registerOrchestrationRoutes(deps);
  registerGitRoutes(deps);
  registerFsRoutes(deps);
  registerDbRoutes(deps);
}
