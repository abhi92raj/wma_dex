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

export class ObservabilityStore {
  private events: ObservabilityEvent[] = [];
  private seq = 1;

  constructor(
    private ws: WsBroadcaster,
    private telemetry: TelemetryCollector
  ) {}

  record(input: Omit<ObservabilityEvent, 'id' | 'ts'> & { ts?: number }): ObservabilityEvent {
    const ev: ObservabilityEvent = {
      id: `obs-${Date.now()}-${this.seq++}`,
      ts: input.ts ?? Date.now(),
      kind: input.kind,
      source: input.source,
      agentId: input.agentId,
      taskId: input.taskId,
      summary: input.summary,
      details: input.details
    };
    this.events.push(ev);
    if (this.events.length > MAX_EVENTS) {
      this.events.splice(0, this.events.length - MAX_EVENTS);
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
