import { useEffect, useState } from 'react';
import { PixelPanel } from './PixelPanel';
import { PixelButton } from './PixelButton';

type Tab = 'activity' | 'graph' | 'comms' | 'usage' | 'failures' | 'templates' | 'knowledge';

interface ObservabilityDashboardProps {
  open: boolean;
  onClose: () => void;
}

export function ObservabilityDashboard({ open, onClose }: ObservabilityDashboardProps) {
  const [tab, setTab] = useState<Tab>('activity');
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [activity, setActivity] = useState<any[]>([]);
  const [graph, setGraph] = useState<any>(null);
  const [comms, setComms] = useState<any[]>([]);
  const [failures, setFailures] = useState<any[]>([]);
  const [usage, setUsage] = useState<any>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [kgQuery, setKgQuery] = useState('');
  const [kgHits, setKgHits] = useState<any[]>([]);
  const [kgTitle, setKgTitle] = useState('');
  const [kgText, setKgText] = useState('');
  const [kgStatus, setKgStatus] = useState<any>(null);

  const cth = (window as any).cth;

  const refresh = async () => {
    if (!cth) return;
    try {
      if (tab === 'activity') {
        const rows = await cth.observabilityActivity?.({ q: query || undefined, kind: kindFilter || undefined, limit: 100 });
        if (Array.isArray(rows)) setActivity(rows);
      } else if (tab === 'graph') {
        const g = await cth.orchestrationGraph?.();
        if (g) setGraph(g);
      } else if (tab === 'comms') {
        const rows = await cth.observabilityCommunications?.(100);
        if (Array.isArray(rows)) setComms(rows);
      } else if (tab === 'failures') {
        const rows = await cth.observabilityFailures?.(100);
        if (Array.isArray(rows)) setFailures(rows);
      } else if (tab === 'usage') {
        const u = await cth.observabilityUsage?.();
        if (u) setUsage(u);
      } else if (tab === 'templates') {
        const list = await cth.agentTemplates?.();
        if (Array.isArray(list)) setTemplates(list);
      } else if (tab === 'knowledge') {
        const st = await cth.knowledgeStatus?.();
        if (st) setKgStatus(st);
      }
    } catch (err) {
      console.error('[ObservabilityDashboard] refresh failed:', err);
    }
  };

  useEffect(() => {
    if (!open) return;
    refresh();
    const unsub = cth?.onObservabilityEvent?.((ev: any) => {
      setActivity((prev) => [ev, ...prev].slice(0, 200));
    });
    return () => { unsub?.(); };
  }, [open, tab, query, kindFilter]);

  if (!open) return null;

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'activity', label: 'Activity' },
    { id: 'graph', label: 'Task Graph' },
    { id: 'comms', label: 'Comms' },
    { id: 'usage', label: 'Usage & Cost' },
    { id: 'failures', label: 'Failures' },
    { id: 'templates', label: 'Workforce' },
    { id: 'knowledge', label: 'Knowledge' }
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 900,
        background: 'rgba(26, 19, 32, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24
      }}
    >
      <div style={{ width: 'min(1040px, 95vw)', height: 'min(740px, 90vh)', display: 'flex', flexDirection: 'column' }}>
        <PixelPanel variant="dialog" title="OBSERVABILITY & WORKFORCE" noPadding>
          <div style={{ display: 'flex', flexDirection: 'column', height: 'min(680px, 82vh)' }}>
            {/* Top tab bar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 14px', borderBottom: '2px solid var(--cth-ink-200)', flexWrap: 'wrap' }}>
              {tabs.map((t) => (
                <PixelButton
                  key={t.id}
                  variant={tab === t.id ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </PixelButton>
              ))}
              <div style={{ flex: 1 }} />
              <PixelButton variant="secondary" size="sm" onClick={refresh}>Refresh</PixelButton>
              <PixelButton variant="secondary" size="sm" onClick={onClose}>Close</PixelButton>
            </div>

            {/* Content */}
            <div style={{ flex: 1, overflow: 'auto', padding: 14, fontSize: 13 }}>
              {tab === 'activity' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search activity stream..."
                      style={{ flex: 1, padding: '6px 10px', border: '2px solid var(--cth-ink-300)', background: 'var(--cth-cream-50)' }}
                    />
                    <select
                      value={kindFilter}
                      onChange={(e) => setKindFilter(e.target.value)}
                      style={{ padding: '6px 10px', border: '2px solid var(--cth-ink-300)', background: 'var(--cth-cream-50)' }}
                    >
                      <option value="">All kinds</option>
                      <option value="task">task</option>
                      <option value="tool">tool</option>
                      <option value="provider">provider</option>
                      <option value="communication">communication</option>
                      <option value="knowledge">knowledge</option>
                      <option value="terminal">terminal</option>
                      <option value="error">error</option>
                    </select>
                  </div>
                  {activity.length === 0 ? (
                    <div style={{ color: 'var(--cth-ink-500)', padding: 16 }}>No recorded events yet.</div>
                  ) : (
                    activity.map((ev) => (
                      <div key={ev.id} style={{ padding: '8px 10px', border: '1px solid var(--cth-ink-200)', background: 'var(--cth-cream-50)' }}>
                        <div style={{ display: 'flex', gap: 8, fontSize: 11, color: 'var(--cth-ink-500)' }}>
                          <span>{new Date(ev.ts).toLocaleTimeString()}</span>
                          <strong>[{ev.kind}]</strong>
                          <span>source: {ev.source}</span>
                          {ev.agentId && <span>agent: {ev.agentId}</span>}
                          {ev.taskId && <span>task: {ev.taskId}</span>}
                        </div>
                        <div style={{ marginTop: 4 }}>{ev.summary}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'graph' && graph && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    <div><strong>Tasks:</strong> {graph.nodes?.length ?? 0}</div>
                    <div><strong>Ready:</strong> {graph.readyTaskIds?.length ?? 0}</div>
                    <div><strong>Deadlock:</strong> {graph.hasDeadlock ? 'YES (Cycle detected)' : 'None'}</div>
                  </div>
                  {graph.workloads?.length > 0 && (
                    <div>
                      <strong>Agent Workloads</strong>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8, marginTop: 6 }}>
                        {graph.workloads.map((w: any) => (
                          <div key={w.agentId} style={{ padding: 8, border: '1px solid var(--cth-ink-200)' }}>
                            <strong>{w.agentId}</strong>
                            <div>Total: {w.total} | To do: {w.todo} | Doing: {w.doing} | Blocked: {w.blocked} | Done: {w.done}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <strong>Task Nodes</strong>
                    {(graph.nodes ?? []).map((n: any) => (
                      <div key={n.id} style={{ padding: 8, marginTop: 6, border: '1px solid var(--cth-ink-200)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div><strong>{n.title}</strong> ({n.id}) — <em>{n.status}</em></div>
                          <div style={{ fontSize: 11, color: 'var(--cth-ink-500)' }}>
                            Assignee: {n.assignee ?? 'unassigned'} | Retries: {n.retries}/{n.maxRetries} | Ready: {n.ready ? 'Yes' : 'No'}
                            {n.dependsOn?.length > 0 && ` | DependsOn: ${n.dependsOn.join(', ')}`}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {n.status === 'failed' && (
                            <PixelButton size="sm" variant="secondary" onClick={async () => { await cth.retryTask?.(n.id); refresh(); }}>Retry</PixelButton>
                          )}
                          {n.approvalRequired && n.approvalStatus !== 'approved' && (
                            <PixelButton size="sm" variant="primary" onClick={async () => { await cth.approveTask?.(n.id, true); refresh(); }}>Approve</PixelButton>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'comms' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {comms.length === 0 ? <div style={{ color: 'var(--cth-ink-500)' }}>No agent-to-agent messages recorded yet.</div> : comms.map((c) => (
                    <div key={c.id} style={{ padding: 8, border: '1px solid var(--cth-ink-200)' }}>
                      <div style={{ fontSize: 11, color: 'var(--cth-ink-500)' }}>{new Date(c.ts).toLocaleTimeString()}</div>
                      <div>{c.summary}</div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'usage' && (
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--cth-font-mono)' }}>
                  {JSON.stringify(usage, null, 2)}
                </pre>
              )}

              {tab === 'failures' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {failures.length === 0 ? <div style={{ color: 'var(--cth-ink-500)' }}>No failures recorded.</div> : failures.map((f) => (
                    <div key={f.id} style={{ padding: 8, border: '1px solid #b91c1c', color: '#991b1b' }}>
                      <div><strong>{new Date(f.ts).toLocaleTimeString()}</strong> [{f.agentId ?? 'system'}]</div>
                      <div>{f.summary}</div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'templates' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
                  {templates.map((t) => (
                    <div key={t.id} style={{ padding: 10, border: '2px solid var(--cth-ink-200)', background: 'var(--cth-cream-50)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong>{t.name}</strong>
                        <span style={{ fontSize: 11 }}>{t.defaultProvider}</span>
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, marginTop: 2 }}>{t.title}</div>
                      <div style={{ fontSize: 12, marginTop: 6, color: 'var(--cth-ink-700)' }}>{t.role}</div>
                      <div style={{ fontSize: 11, marginTop: 6, color: 'var(--cth-ink-500)' }}>Skills: {(t.skills ?? []).join(', ')}</div>
                    </div>
                  ))}
                </div>
              )}

              {tab === 'knowledge' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {kgStatus && (
                    <div style={{ fontSize: 12 }}>
                      <strong>Store:</strong> {kgStatus.root} | <strong>Docs:</strong> {kgStatus.docCount} | <strong>Chunks:</strong> {kgStatus.chunkCount}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      value={kgQuery}
                      onChange={(e) => setKgQuery(e.target.value)}
                      placeholder="Search knowledge base..."
                      style={{ flex: 1, padding: '6px 10px', border: '2px solid var(--cth-ink-300)' }}
                    />
                    <PixelButton size="sm" variant="primary" onClick={async () => {
                      const hits = await cth.knowledgeSearch?.(kgQuery, 10);
                      setKgHits(Array.isArray(hits) ? hits : []);
                    }}>Search</PixelButton>
                  </div>
                  {kgHits.map((h, i) => (
                    <div key={`${h.docId}-${i}`} style={{ padding: 8, border: '1px solid var(--cth-ink-200)' }}>
                      <div><strong>{h.title}</strong> (score: {Number(h.score).toFixed(3)})</div>
                      <div style={{ fontSize: 12, marginTop: 4 }}>{h.snippet}</div>
                    </div>
                  ))}
                  <div style={{ borderTop: '2px solid var(--cth-ink-200)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <strong>Ingest Document Text</strong>
                    <input
                      value={kgTitle}
                      onChange={(e) => setKgTitle(e.target.value)}
                      placeholder="Document title"
                      style={{ padding: '6px 10px', border: '2px solid var(--cth-ink-300)' }}
                    />
                    <textarea
                      value={kgText}
                      onChange={(e) => setKgText(e.target.value)}
                      placeholder="Paste markdown, notes, or specification..."
                      rows={4}
                      style={{ padding: '6px 10px', border: '2px solid var(--cth-ink-300)' }}
                    />
                    <div>
                      <PixelButton size="sm" variant="primary" onClick={async () => {
                        if (!kgText.trim()) return;
                        await cth.knowledgeIngestText?.(kgText, kgTitle || 'Untitled Note');
                        setKgTitle('');
                        setKgText('');
                        refresh();
                      }}>Ingest Text</PixelButton>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </PixelPanel>
      </div>
    </div>
  );
}
