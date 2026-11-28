/**
 * Execution Observability Store — records actual observable events across
 * tasks, tools, provider telemetry, agent-to-agent communication, knowledge
 * retrieval, and terminal lifecycle.
 *
 * Strictly distinguishes recorded facts from estimated/inferred values.
 */
import type { TelemetryCollector, TelemetrySnapshot } from '../main/telemetry';
import type { WsBroadcaster } from './wsServer';

export type ObservabilityKind =
  | 'task'
  | 'tool'
  | 'provider'
  | 'communication'
  | 'knowledge'
  | 'terminal'
  | 'error';

export type ObservabilitySource = 'recorded' | 'estimated';

export interface ObservabilityEvent {
  id: string;
  ts: number;
  kind: ObservabilityKind;
  source: ObservabilitySource;
  agentId?: string;
  taskId?: string;
  summary: string;
  details?: Record<string, unknown>;
}

const MAX_EVENTS = 2000;
/** Rows kept on disk (trimmed at start and hourly). */
export const MAX_STORED_EVENTS = 50_000;

/** Where events are kept across restarts (PersistStore on the server). Optional: without it, memory only. */
export interface ObservabilityPersistence {
  addObservabilityEvent(row: { id: string; ts: number; kind: string; source: string; agentId?: string | null; taskId?: string | null; summary: string; details?: string | null }): void;
  recentObservabilityEvents(limit: number): Array<{ id: string; ts: number; kind: string; source: string; agentId?: string | null; taskId?: string | null; summary: string; details?: string | null }>;
  trimObservabilityEvents(keep: number): void;
}

const SECRET_KEY = /token|secret|password|passwd|authorization|api[-_]?key|^key$|cookie/i;
/** Never store a secret-looking value (shallow + one level deep). */
export function scrubDetails(details: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!details) return details;
  const clean = (v: unknown, depth: number): unknown => {
    if (!v || typeof v !== 'object' || Array.isArray(v) || depth > 1) return v;
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = SECRET_KEY.test(k) ? '[redacted]' : clean(val, depth + 1);
    return out;
  };
  return clean(details, 0) as Record<string, unknown>;
}

export class ObservabilityStore {
  private events: ObservabilityEvent[] = [];
  private seq = 1;

  private trimTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private ws: WsBroadcaster,
    private telemetry: TelemetryCollector,
    private store?: ObservabilityPersistence
  ) {
    if (!store) return;
    try {
      store.trimObservabilityEvents(MAX_STORED_EVENTS);
      // Newest first from the store; keep chronological order in memory.
      this.events = store.recentObservabilityEvents(MAX_EVENTS).reverse().map((r) => ({
        id: r.id, ts: r.ts, kind: r.kind as ObservabilityKind, source: r.source as ObservabilitySource,
        agentId: r.agentId ?? undefined, taskId: r.taskId ?? undefined, summary: r.summary,
        details: r.details ? safeParse(r.details) : undefined
      }));
      this.seq = this.events.length + 1;
      this.trimTimer = setInterval(() => { try { store.trimObservabilityEvents(MAX_STORED_EVENTS); } catch { /* best-effort */ } }, 3_600_000);
      this.trimTimer.unref?.();
    } catch (e) {
      console.error('[observability] could not load stored events:', e);
    }
  }

  stop(): void {
    if (this.trimTimer) { clearInterval(this.trimTimer); this.trimTimer = null; }
  }

  record(input: Omit<ObservabilityEvent, 'id' | 'ts'> & { ts?: number }): ObservabilityEvent {
    const ev: ObservabilityEvent = {
      id: `obs-${Date.now()}-${this.seq++}`,
      ts: input.ts ?? Date.now(),
      kind: input.kind,
      source: input.source,
      agentId: input.agentId,
      taskId: input.taskId,
      summary: input.summary,
      details: scrubDetails(input.details)
    };
    this.events.push(ev);
    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS);
    }
    if (this.store) {
      try {
        this.store.addObservabilityEvent({ id: ev.id, ts: ev.ts, kind: ev.kind, source: ev.source, agentId: ev.agentId ?? null,
          taskId: ev.taskId ?? null, summary: ev.summary, details: ev.details ? JSON.stringify(ev.details) : null });
      } catch (e) { console.error('[observability] could not store event:', e); }
    }
    this.ws.broadcast('observability:event', ev);
    return ev;
  }

  queryActivity(opts: {
    agentId?: string;
    kind?: ObservabilityKind;
    taskId?: string;
    q?: string;
    limit?: number;
  } = {}): ObservabilityEvent[] {
    const lim = Math.min(Math.max(opts.limit ?? 100, 1), 500);
    const needle = (opts.q ?? '').trim().toLowerCase();
    const out: ObservabilityEvent[] = [];
    for (let i = this.events.length - 1; i >= 0 && out.length < lim; i--) {
      const ev = this.events[i];
      if (opts.agentId && ev.agentId !== opts.agentId) continue;
      if (opts.kind && ev.kind !== opts.kind) continue;
      if (opts.taskId && ev.taskId !== opts.taskId) continue;
      if (needle) {
        const hay = `${ev.summary} ${ev.agentId ?? ''} ${ev.taskId ?? ''} ${JSON.stringify(ev.details ?? {})}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }
      out.push(ev);
    }
    return out;
  }

  traceTask(taskId: string): {
    taskId: string;
    events: ObservabilityEvent[];
    eventCount: number;
  } {
    const events = this.events.filter(
      (ev) => ev.taskId === taskId || ev.details?.taskId === taskId
    );
    return { taskId, events, eventCount: events.length };
  }

  communications(limit = 100): ObservabilityEvent[] {
    return this.queryActivity({ kind: 'communication', limit });
  }

  failures(limit = 100): ObservabilityEvent[] {
    const lim = Math.min(Math.max(limit, 1), 500);
    const out: ObservabilityEvent[] = [];
    for (let i = this.events.length - 1; i >= 0 && out.length < lim; i--) {
      const ev = this.events[i];
      if (ev.kind === 'error' || ev.details?.status === 'failed' || ev.details?.exitCode && ev.details.exitCode !== 0) {
        out.push(ev);
      }
    }
    return out;
  }

  usageSummary(): {
    telemetry: TelemetrySnapshot;
    recordedEventsCount: number;
  } {
    return {
      telemetry: this.telemetry.snapshot(),
      recordedEventsCount: this.events.length
    };
  }
}

function safeParse(text: string): Record<string, unknown> | undefined {
  try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : undefined; } catch { return undefined; }
}
