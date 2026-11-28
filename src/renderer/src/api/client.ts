/**
 * Browser API Client — drop-in replacement for Electron's `window.cth` preload bridge.
 *
 * When running inside Electron, `window.cth` is already injected by `src/preload/index.ts`,
 * so this module is a no-op.
 *
 * When running in a standalone browser (Vite dev server on :3000 or built static bundle),
 * this module installs `window.cth` backed by:
 *   - REST calls to `/api/*`
 *   - WebSocket event streaming & RPC on `/ws` (with automatic reconnect)
 *   - Safe no-op/browser fallbacks for Electron-window-only methods
 */

type Listener = (...args: any[]) => void;

const TOKEN_STORAGE_KEY = 'md_api_token';

function resolveApiToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const fromUrl = url.searchParams.get('token');
    if (fromUrl) {
      sessionStorage.setItem(TOKEN_STORAGE_KEY, fromUrl);
      url.searchParams.delete('token');
      window.history.replaceState({}, '', url.toString());
      return fromUrl;
    }
    return sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

const API_TOKEN = resolveApiToken();

class WebSocketBridge {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  private reconnectDelay = 500;
  private closed = false;

  constructor() {
    this.connect();
  }

  private connect(): void {
    if (this.closed || typeof window === 'undefined') return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const tokenQuery = API_TOKEN ? `?token=${encodeURIComponent(API_TOKEN)}` : '';
    const url = `${proto}//${window.location.host}/ws${tokenQuery}`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectDelay = 500;
      this.emitLocal('ws:connected', { url });
    };

    ws.onmessage = (ev) => {
      let msg: any;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      // RPC response
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id)!;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error));
        else p.resolve(msg.result);
        return;
      }
      // Broadcast event { channel, payload }
      if (msg.channel) {
        this.emitLocal(msg.channel, msg.payload);
      }
    };

    ws.onclose = () => {
      this.ws = null;
      if (this.closed) return;
      const delay = this.reconnectDelay;
      this.reconnectDelay = Math.min(this.reconnectDelay * 1.5, 10_000);
      setTimeout(() => this.connect(), delay);
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  private emitLocal(channel: string, payload: any): void {
    const set = this.listeners.get(channel);
    if (!set) return;
    for (const fn of set) {
      try {
        if (Array.isArray(payload)) fn(...payload);
        else fn(payload);
      } catch (err) {
        console.error(`[ws-client] listener error on ${channel}:`, err);
      }
    }
  }

  on(channel: string, cb: Listener): () => void {
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
    }
    set.add(cb);
    return () => {
      set!.delete(cb);
      if (set!.size === 0) this.listeners.delete(channel);
    };
  }

  async rpc(method: string, params?: unknown): Promise<any> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error(`WebSocket not connected for RPC: ${method}`);
    }
    const id = `req-${this.nextId++}`;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws!.send(JSON.stringify({ id, method, params }));
    });
  }
}

async function apiFetch<T = any>(path: string, opts?: RequestInit): Promise<T> {
  const authHeader: Record<string, string> = API_TOKEN ? { Authorization: `Bearer ${API_TOKEN}` } : {};
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...authHeader, ...(opts?.headers ?? {}) },
    ...opts
  });
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`API ${path} failed (${res.status}): ${text}`);
  }
  return res.json() as Promise<T>;
}

const post = <T = any>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined });

const patch = <T = any>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: 'PATCH', body: body !== undefined ? JSON.stringify(body) : undefined });

function installWebBridge(): void {
  if (typeof window === 'undefined') return;
  if ((window as any).cth) return; // Electron preload already installed

  const ws = new WebSocketBridge();

  const knownMethods: Record<string, any> = {
    // ── Config ──
    getConfig: () => apiFetch('/api/config'),
    updateConfig: (p: any) => patch('/api/config', p).then(() => apiFetch('/api/config')),
    ensureHarnessHome: (path: string) => post('/api/config/harness-home', { path }),
    folderState: (path: string) => post('/api/config/folder-state', { path }),
    onConfigChanged: (cb: Listener) => ws.on('config:changed', cb),

    // ── PTY / Terminal ──
    listPtys: () => apiFetch('/api/pty/list'),
    spawnPty: (opts: any) => post('/api/pty/spawn', opts),
    writePty: (id: string, data: string) => post('/api/pty/write', { id, data }),
    resizePty: (id: string, cols: number, rows: number) => post('/api/pty/resize', { id, cols, rows }),
    redrawPty: (id: string) => post('/api/pty/redraw', { id }),
    killPty: (id: string) => post('/api/pty/kill', { id }),
    onPtyData: (id: string, cb: (data: string) => void) => {
      let active = true;
      const unsub = ws.on(`pty:data:${id}`, cb);
      void apiFetch<{ data: string; offset: number }>(`/api/pty/${encodeURIComponent(id)}/scrollback`)
        .then((res) => {
          if (active && res?.data) cb(res.data);
        })
        .catch(() => { /* scrollback optional */ });
      return () => {
        active = false;
        unsub();
      };
    },
    onPtyExit: (id: string, cb: (info: any) => void) => ws.on(`pty:exit:${id}`, cb),

    // ── Hive ──
    hiveRegistry: () => apiFetch('/api/hive/registry'),
    hiveTasks: () => apiFetch('/api/hive/tasks'),
    hiveTasksSince: (_since: string) =>
      apiFetch('/api/hive/tasks').then((tasks) => ({ stamp: String(Date.now()), tasks })),
    hiveTasksArchive: async () => ({ tasks: [] }),
    hiveBoard: () => apiFetch('/api/hive/board'),
    hiveLog: (limit = 200) => apiFetch(`/api/hive/log?limit=${limit}`),
    hiveInbox: (agentId: string) => apiFetch(`/api/hive/messages/${encodeURIComponent(agentId)}`),
    hiveMemory: (agentId: string) => apiFetch(`/api/hive/memory/${encodeURIComponent(agentId)}`),
    hiveTicketPrefix: async () => 'MD',
    hiveSend: (msg: any, from?: string) =>
      post('/api/hive/dispatch', { text: msg?.body ?? '', to: msg?.to, subject: msg?.subject, from }).then((message) => ({ ok: true, message })),
    hiveAddTask: (task: any) => post('/api/hive/task', task).then((ok) => ({ ok: !!ok })),
    hivePatchTask: (id: string, p: any) => patch(`/api/hive/task/${encodeURIComponent(id)}`, p).then((ok) => ({ ok: !!ok })),
    hiveDeleteTask: (id: string) => apiFetch(`/api/hive/task/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    hivePatchAgentRole: (id: string, role: string) => post(`/api/hive/agent/${encodeURIComponent(id)}/role`, { role }),
    hiveRenameAgent: (id: string, name: string) => post(`/api/hive/agent/${encodeURIComponent(id)}/rename`, { name }),
    hiveSetAgentHold: (id: string, hold: boolean) => post(`/api/hive/agent/${encodeURIComponent(id)}/hold`, { hold }),
    dispatch: (text: string, to?: string) => post('/api/hive/dispatch', { text, to }),
    createTask: (task: any) => post('/api/hive/task', task),
    updateTask: (taskId: string, p: any) => patch(`/api/hive/task/${encodeURIComponent(taskId)}`, p),

    // ── Memory & Knowledge ──
    memoryStatus: () => apiFetch('/api/memory/status'),
    searchMemory: (query: string, wing?: string) => post('/api/memory/search', { query, wing }),
    memorySearch: (query: string, limit?: number) => post('/api/memory/search', { query, limit }),
    kgStatus: () => apiFetch('/api/knowledge/status'),
    knowledgeStatus: () => apiFetch('/api/knowledge/status'),
    knowledgeSearch: (query: string, limit?: number) => post('/api/knowledge/search', { query, limit }),
    knowledgeList: () => apiFetch('/api/knowledge/docs'),
    knowledgeIngestText: (text: string, title?: string, tags?: string[]) => post('/api/knowledge/ingest-text', { text, title, tags }),

    // ── Telemetry & Observability ──
    telemetrySnapshot: () => apiFetch('/api/telemetry/snapshot'),
    telemetrySpans: (agentId: string) => apiFetch(`/api/telemetry/spans/${encodeURIComponent(agentId)}`),
    onTelemetryEvent: (cb: Listener) => ws.on('telemetry:event', cb),
    onBreakerState: (cb: Listener) => ws.on('control:breakerState', cb),
    observabilityActivity: (params?: { agentId?: string; kind?: string; taskId?: string; q?: string; limit?: number }) => {
      const qs = new URLSearchParams();
      if (params?.agentId) qs.set('agentId', params.agentId);
      if (params?.kind) qs.set('kind', params.kind);
      if (params?.taskId) qs.set('taskId', params.taskId);
      if (params?.q) qs.set('q', params.q);
      if (params?.limit) qs.set('limit', String(params.limit));
      return apiFetch(`/api/observability/activity?${qs.toString()}`);
    },
    observabilityTaskTrace: (taskId: string) => apiFetch(`/api/observability/tasks/${encodeURIComponent(taskId)}/trace`),
    observabilityCommunications: (limit = 100) => apiFetch(`/api/observability/communications?limit=${limit}`),
    observabilityFailures: (limit = 100) => apiFetch(`/api/observability/failures?limit=${limit}`),
    observabilityUsage: () => apiFetch('/api/observability/usage'),
    onObservabilityEvent: (cb: Listener) => ws.on('observability:event', cb),

    // ── Specialist Templates & Orchestration ──
    agentTemplates: () => apiFetch('/api/agents/templates'),
    saveAgentTemplate: (template: any) => post('/api/agents/templates', template),
    deleteAgentTemplate: (id: string) => apiFetch(`/api/agents/templates/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    orchestrationGraph: () => apiFetch('/api/orchestration/graph'),
    retryTask: (taskId: string, maxRetries?: number) => post(`/api/orchestration/task/${encodeURIComponent(taskId)}/retry`, { maxRetries }),
    approveTask: (taskId: string, approved: boolean, note?: string) => post(`/api/orchestration/task/${encodeURIComponent(taskId)}/approval`, { approved, note }),

    // ── Git ──
    gitStatus: (root: string) => post('/api/git/status', { root }),
    gitLog: (root: string, count?: number) => post('/api/git/log', { root, count }),
    gitBranches: (root: string) => post('/api/git/branches', { root }),
    gitDiff: (root: string, path: string) => post('/api/git/diff', { root, path }),

    // ── Filesystem ──
    listDir: (root: string, rel?: string) => post('/api/fs/list', { root, rel }),
    readFile: (root: string, rel: string) => post('/api/fs/read', { root, rel }),
    writeFile: (root: string, rel: string, content: string) => post('/api/fs/write', { root, rel, content }),
    searchFiles: (root: string, query: string, options?: any) => post('/api/fs/search', { root, query, options }),

    // ── DB / Command History ──
    historyPage: (req: any) =>
      apiFetch(`/api/db/command-history?${req?.agentId ? `agentId=${encodeURIComponent(req.agentId)}&` : ''}limit=${req?.limit ?? 50}`).then((rows) => ({ rows, hasMore: false })),
    historyAdd: (entry: { agentId: string; cwd?: string; text: string }) =>
      post('/api/db/command-history', entry),
    listCommandHistory: (agentId?: string, limit = 50) =>
      apiFetch(`/api/db/command-history?${agentId ? `agentId=${encodeURIComponent(agentId)}&` : ''}limit=${limit}`),
    addCommandHistory: (agentId: string, cwd: string | null, text: string) =>
      post('/api/db/command-history', { agentId, cwd, text }),

    // ── App / Platform / Window Chrome ──
    platform: navigator.userAgent.includes('Win') ? 'win32' : navigator.userAgent.includes('Mac') ? 'darwin' : 'linux',
    appInfo: () => apiFetch('/api/version').then((v) => ({ version: v.version ?? '0.6.0', changelog: '' })),
    windowChrome: {
      popupMenu: async () => ({ ok: false }),
      setControls: async () => ({ ok: false })
    },

    // ── Browser-safe window/UI stubs for Electron-only APIs ──
    getWindowVisibility: async () => ({ hidden: document.hidden }),
    onWindowVisibility: (cb: (v: { hidden: boolean }) => void) => {
      const handler = () => cb({ hidden: document.hidden });
      document.addEventListener('visibilitychange', handler);
      return () => document.removeEventListener('visibilitychange', handler);
    },
    reportFloorState: () => undefined,
    copyToClipboard: async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: String(err) };
      }
    },
    readClipboard: async () => {
      try { return await navigator.clipboard.readText(); } catch { return ''; }
    },
    readClipboardSync: () => '',
    graphicsStatus: async () => ({ mode: 'auto', active: 'webgl', fallback: false }),
    integrityIssues: async () => [],
    devNoGod: async () => false,
    trackMessageSent: async () => undefined
  };

  const proxy = new Proxy(knownMethods, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      // Event listener convention: onXxx(cb) or onXxx(id, cb)
      if (prop.startsWith('on') && prop.length > 2) {
        return (...args: any[]) => {
          const cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
          if (!cb) return () => undefined;
          const channel = prop.slice(2, 3).toLowerCase() + prop.slice(3);
          return ws.on(channel, cb);
        };
      }
      // Fallback: async no-op / warning so UI doesn't crash on unimplemented IPC methods yet
      return async (..._args: any[]) => {
        console.debug(`[web-bridge] unmapped cth.${prop} called`);
        return undefined;
      };
    }
  });

  (window as any).cth = proxy;
  console.info('[web-bridge] Browser API client installed on window.cth');
}

installWebBridge();
export {};
