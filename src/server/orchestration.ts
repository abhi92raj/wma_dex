/**
 * Orchestration view and controls over the REAL hive task card (src/main/hive.ts `HiveTask`):
 * status 'todo' | 'doing' | 'blocked' | 'done', owner field `assignee`, numeric priority.
 *
 * Decisions (docs/build/progress.md): approvals and retry limits are ENFORCED (D6) through the
 * existing Ask me flow — a card waiting for approval is `blocked` with a `humanQA` question, which
 * Michael's protocol already treats as "waiting for the person". No new task status: a failed task
 * is `blocked` with a note (no schema change, D17).
 *
 * Extra card fields used here (merged by hive.patchTask, ignored by the rest of the app):
 * retries, maxRetries, approvalRequired, approvalStatus, approvalNote.
 */
import type { HiveManager, HiveTask, HumanQA } from '../main/hive';

type Card = HiveTask & {
  retries?: number;
  maxRetries?: number;
  approvalRequired?: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  approvalNote?: string;
};

export interface GraphNode {
  id: string;
  title: string;
  status: HiveTask['status'];
  assignee?: string;
  priority?: number;
  dependsOn: string[];
  blockedByUnfinished: string[];
  ready: boolean;
  retries: number;
  maxRetries: number;
  approvalRequired?: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
}

export interface GraphEdge { from: string; to: string }

export interface WorkloadSummary {
  agentId: string;
  total: number;
  todo: number;
  doing: number;
  blocked: number;
  done: number;
}

export interface OrchestrationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  cycles: string[][];
  hasDeadlock: boolean;
  readyTaskIds: string[];
  workloads: WorkloadSummary[];
}

export const DEFAULT_MAX_RETRIES = 2;

function readCards(hive: Pick<HiveManager, 'tasks'>): Card[] {
  const raw = hive.tasks() as { tasks?: Card[] } | Card[] | null;
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.tasks)) return raw.tasks;
  return [];
}

function detectCycles(adj: Map<string, string[]>): string[][] {
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const dfs = (u: string) => {
    state.set(u, 1);
    stack.push(u);
    for (const v of adj.get(u) ?? []) {
      const s = state.get(v) ?? 0;
      if (s === 1) {
        const idx = stack.indexOf(v);
        if (idx !== -1) cycles.push([...stack.slice(idx), v]);
      } else if (s === 0 && adj.has(v)) {
        dfs(v);
      }
    }
    stack.pop();
    state.set(u, 2);
  };
  for (const id of adj.keys()) if ((state.get(id) ?? 0) === 0) dfs(id);
  return cycles;
}

const waitingForApproval = (t: Card): boolean => t.approvalRequired === true && t.approvalStatus !== 'approved';

export function buildOrchestrationGraph(hive: Pick<HiveManager, 'tasks'>): OrchestrationGraph {
  const tasks = readCards(hive);
  const byId = new Map(tasks.map((t) => [t.id, t] as const));
  const adj = new Map<string, string[]>();
  const edges: GraphEdge[] = [];
  const nodes: GraphNode[] = [];
  const workloads = new Map<string, WorkloadSummary>();

  for (const t of tasks) {
    const deps = Array.isArray(t.dependsOn) ? t.dependsOn.filter((d): d is string => typeof d === 'string') : [];
    adj.set(t.id, deps);
    for (const d of deps) edges.push({ from: d, to: t.id });
    const unfinished = deps.filter((d) => byId.has(d) && byId.get(d)!.status !== 'done');
    const ready = t.status === 'todo' && unfinished.length === 0 && !waitingForApproval(t);
    nodes.push({
      id: t.id,
      title: String(t.title ?? t.id),
      status: t.status,
      assignee: t.assignee,
      priority: typeof t.priority === 'number' ? t.priority : undefined,
      dependsOn: deps,
      blockedByUnfinished: unfinished,
      ready,
      retries: Number(t.retries ?? 0),
      maxRetries: Number(t.maxRetries ?? DEFAULT_MAX_RETRIES),
      approvalRequired: t.approvalRequired,
      approvalStatus: t.approvalStatus
    });
    const who = t.assignee || 'unassigned';
    const w = workloads.get(who) ?? { agentId: who, total: 0, todo: 0, doing: 0, blocked: 0, done: 0 };
    w.total++;
    if (t.status === 'doing') w.doing++;
    else if (t.status === 'done') w.done++;
    else if (t.status === 'blocked' || unfinished.length > 0 || waitingForApproval(t)) w.blocked++;
    else w.todo++;
    workloads.set(who, w);
  }

  const cycles = detectCycles(adj);
  return {
    nodes,
    edges,
    cycles,
    hasDeadlock: cycles.length > 0,
    readyTaskIds: nodes.filter((n) => n.ready).map((n) => n.id),
    workloads: [...workloads.values()]
  };
}

type HiveOps = Pick<HiveManager, 'tasks' | 'patchTask'>;

/** Put a card back in To do for another attempt — refused at the retry limit. */
export function retryHiveTask(hive: HiveOps, taskId: string, maxRetries = DEFAULT_MAX_RETRIES): { ok: boolean; error?: string; retries?: number } {
  const task = readCards(hive).find((t) => t.id === taskId || t.alias === taskId);
  if (!task) return { ok: false, error: `Task not found: ${taskId}` };
  const current = Number(task.retries ?? 0);
  const limit = Number(task.maxRetries ?? maxRetries);
  if (current >= limit) return { ok: false, error: `Retry limit reached (${current}/${limit})`, retries: current };
  if (waitingForApproval(task)) return { ok: false, error: 'This task is waiting for approval', retries: current };
  const next = current + 1;
  const ok = hive.patchTask(task.id, { status: 'todo', retries: next, maxRetries: limit } as Partial<Card>);
  return ok ? { ok: true, retries: next } : { ok: false, error: 'Failed to update the task' };
}

export const approvalQuestion = (title: string): string => `Approve "${title}"?`;

/** Hold a card for the person's OK: blocked, with an Ask me question (Approve / Reject). */
export function requestTaskApproval(hive: HiveOps, taskId: string, now = new Date()): { ok: boolean; error?: string } {
  const task = readCards(hive).find((t) => t.id === taskId || t.alias === taskId);
  if (!task) return { ok: false, error: `Task not found: ${taskId}` };
  if (task.status === 'done') return { ok: false, error: 'This task is already done' };
  const q = approvalQuestion(String(task.title ?? task.id));
  const qa: HumanQA = { q, askedAt: now.toISOString(), options: [{ label: 'Approve' }, { label: 'Reject' }], recommended: 0 };
  const humanQA = [...(task.humanQA ?? []).filter((e) => !(e.q === q && !e.a && !e.dismissedAt)), qa];
  const ok = hive.patchTask(task.id, { status: 'blocked', approvalRequired: true, approvalStatus: 'pending', humanQA } as Partial<Card>);
  return ok ? { ok: true } : { ok: false, error: 'Failed to update the task' };
}

/** The person's decision: approved → To do (can be picked up); rejected → stays blocked, with the note. */
export function resolveTaskApproval(hive: HiveOps, taskId: string, approved: boolean, note?: string, now = new Date()): { ok: boolean; error?: string } {
  const task = readCards(hive).find((t) => t.id === taskId || t.alias === taskId);
  if (!task) return { ok: false, error: `Task not found: ${taskId}` };
  const q = approvalQuestion(String(task.title ?? task.id));
  const answer = approved ? 'Approve' : 'Reject';
  const humanQA = (task.humanQA ?? []).map((e) => (e.q === q && !e.a && !e.dismissedAt
    ? { ...e, a: note ? `${answer} — ${note}` : answer, answeredAt: now.toISOString(), chosen: [approved ? 0 : 1] }
    : e));
  const ok = hive.patchTask(task.id, {
    approvalRequired: true,
    approvalStatus: approved ? 'approved' : 'rejected',
    status: approved ? 'todo' : 'blocked',
    humanQA,
    ...(note ? { approvalNote: note } : {})
  } as Partial<Card>);
  return ok ? { ok: true } : { ok: false, error: 'Failed to update the task' };
}
