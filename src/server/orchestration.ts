/**
 * Advanced Hive Orchestration — Task Dependency Graph, Deadlock Detection,
 * Agent Workload Tracking, Retry Policies, and Human Approval Checkpoints.
 */
import type { HiveManager, HiveTask } from '../main/hive';

export interface GraphNode {
  id: string;
  title: string;
  status: string;
  owner?: string;
  priority?: string;
  dependsOn: string[];
  blockedByUnfinished: string[];
  ready: boolean;
  retries: number;
  maxRetries: number;
  approvalRequired?: boolean;
  approvalStatus?: 'pending' | 'approved' | 'rejected';
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface WorkloadSummary {
  agentId: string;
  total: number;
  inProgress: number;
  pending: number;
  blocked: number;
  done: number;
  failed: number;
}

export interface OrchestrationGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  cycles: string[][];
  hasDeadlock: boolean;
  readyTaskIds: string[];
  workloads: WorkloadSummary[];
}

function readTasksArray(hive: HiveManager): HiveTask[] {
  const raw = hive.tasks() as { tasks?: HiveTask[] } | HiveTask[] | null;
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.tasks)) return raw.tasks;
  return [];
}

function detectCycles(adj: Map<string, string[]>): string[][] {
  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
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
      } else if (s === 0) {
        dfs(v);
      }
    }
    stack.pop();
    state.set(u, 2);
  };

  for (const id of adj.keys()) {
    if ((state.get(id) ?? 0) === 0) dfs(id);
  }
  return cycles;
}

export function buildOrchestrationGraph(hive: HiveManager): OrchestrationGraph {
  const tasks = readTasksArray(hive);
  const byId = new Map<string, any>();
  for (const t of tasks) byId.set(t.id, t);

  const adj = new Map<string, string[]>();
  const edges: GraphEdge[] = [];
  const nodes: GraphNode[] = [];
  const workloadMap = new Map<string, WorkloadSummary>();

  const getWorkload = (agentId: string): WorkloadSummary => {
    let w = workloadMap.get(agentId);
    if (!w) {
      w = { agentId, total: 0, inProgress: 0, pending: 0, blocked: 0, done: 0, failed: 0 };
      workloadMap.set(agentId, w);
    }
    return w;
  };

  for (const t of tasks as any[]) {
    const deps: string[] = Array.isArray(t.dependsOn)
      ? t.dependsOn.filter((d: unknown) => typeof d === 'string')
      : [];
    adj.set(t.id, deps);
    for (const d of deps) edges.push({ from: d, to: t.id });

    const unfinished = deps.filter((d) => {
      const depTask = byId.get(d);
      return depTask && depTask.status !== 'done' && depTask.status !== 'completed';
    });

    const status = String(t.status ?? 'pending');
    const approvalBlocked = t.approvalRequired === true && t.approvalStatus !== 'approved';
    const ready = (status === 'pending' || status === 'todo') && unfinished.length === 0 && !approvalBlocked;

    nodes.push({
      id: t.id,
      title: String(t.title ?? t.id),
      status,
      owner: t.owner,
      priority: t.priority,
      dependsOn: deps,
      blockedByUnfinished: unfinished,
      ready,
      retries: Number(t.retries ?? 0),
      maxRetries: Number(t.maxRetries ?? 2),
      approvalRequired: t.approvalRequired,
      approvalStatus: t.approvalStatus
    });

    const owner = String(t.owner || 'unassigned');
    const w = getWorkload(owner);
    w.total++;
    if (status === 'in_progress' || status === 'running') w.inProgress++;
    else if (status === 'done' || status === 'completed') w.done++;
    else if (status === 'failed' || status === 'error') w.failed++;
    else if (unfinished.length > 0 || approvalBlocked) w.blocked++;
    else w.pending++;
  }

  const cycles = detectCycles(adj);
  return {
    nodes,
    edges,
    cycles,
    hasDeadlock: cycles.length > 0,
    readyTaskIds: nodes.filter((n) => n.ready).map((n) => n.id),
    workloads: Array.from(workloadMap.values())
  };
}

export function retryHiveTask(
  hive: HiveManager,
  taskId: string,
  maxRetries = 2
): { ok: boolean; error?: string; retries?: number } {
  const tasks = readTasksArray(hive) as any[];
  const task = tasks.find((t) => t.id === taskId);
  if (!task) return { ok: false, error: `Task not found: ${taskId}` };
  const current = Number(task.retries ?? 0);
  const limit = Number(task.maxRetries ?? maxRetries);
  if (current >= limit) {
    return { ok: false, error: `Retry limit reached (${current}/${limit})`, retries: current };
  }
  const nextRetries = current + 1;
  const ok = hive.patchTask(taskId, {
    status: 'pending',
    retries: nextRetries,
    maxRetries: limit
  } as any);
  return ok ? { ok: true, retries: nextRetries } : { ok: false, error: 'Failed to patch task' };
}

export function resolveTaskApproval(
  hive: HiveManager,
  taskId: string,
  approved: boolean,
  note?: string
): { ok: boolean; error?: string } {
  const ok = hive.patchTask(taskId, {
    approvalRequired: true,
    approvalStatus: approved ? 'approved' : 'rejected',
    ...(note ? { approvalNote: note } : {})
  } as any);
  return ok ? { ok: true } : { ok: false, error: `Task not found: ${taskId}` };
}
