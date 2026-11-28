/**
 * Browser API Client — drop-in replacement for Electron's `window.cth` preload bridge.
 *
 * When running inside Electron, `window.cth` is already injected by `src/preload/index.ts`,
 * so this module is a no-op.
 *
 * When running in a standalone browser (Vite dev server on :3000 or built static bundle),
 * this module installs `window.cth` using `buildCthApi(transport)` backed by:
 *   - WebSocket RPC & event streaming on `/ws` (queued during reconnect, 60s RPC timeout)
 *   - REST overrides for existing `/api/*` endpoints + browser-safe window/clipboard stubs
 */
import { buildCthApi, type CthTransport } from '../../../preload/cthApi';
import { chooseFolderInBrowser } from './folderPicker';
import { encodeArgs } from '../../../core/rpcWire';

type Listener = (...args: any[]) => void;
type RawListener = (event: unknown, ...args: any[]) => void;

const TOKEN_STORAGE_KEY = 'md_api_token';
const RPC_TIMEOUT_MS = 60_000;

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
  private rawListeners = new Map<string, Set<RawListener>>();
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private queued: string[] = [];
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
      while (this.queued.length > 0 && ws.readyState === WebSocket.OPEN) {
        ws.send(this.queued.shift()!);
      }
      this.emitLocal('ws:connected', [{ url }]);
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
        clearTimeout(p.timer);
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
    const set = this.rawListeners.get(channel);
    if (!set) return;
    const args = Array.isArray(payload) ? payload : payload === undefined ? [] : [payload];
    for (const fn of set) {
      try {
        fn({}, ...args);
      } catch (err) {
        console.error(`[ws-client] listener error on ${channel}:`, err);
      }
    }
  }

  onRaw(channel: string, listener: RawListener): void {
    let set = this.rawListeners.get(channel);
    if (!set) {
      set = new Set();
      this.rawListeners.set(channel, set);
    }
    set.add(listener);
  }

  offRaw(channel: string, listener: RawListener): void {
    const set = this.rawListeners.get(channel);
    if (!set) return;
    set.delete(listener);
    if (set.size === 0) this.rawListeners.delete(channel);
  }

  on(channel: string, cb: Listener): () => void {
    const wrapper: RawListener = (_evt, ...args) => cb(...args);
    this.onRaw(channel, wrapper);
    return () => this.offRaw(channel, wrapper);
  }

  rpc(method: string, params: unknown[] = []): Promise<any> {
    const id = `req-${this.nextId++}`;
    const frame = JSON.stringify({ id, method, params: encodeArgs(params) });

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(new Error(`RPC timeout (${method})`));
        }
      }, RPC_TIMEOUT_MS);

      this.pending.set(id, { resolve, reject, timer });

      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(frame);
      } else {
        this.queued.push(frame);
      }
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
  const platform = navigator.userAgent.includes('Win')
    ? 'win32'
    : navigator.userAgent.includes('Mac')
      ? 'darwin'
      : 'linux';

  const transport: CthTransport = {
    invoke: (channel, ...args) => ws.rpc(channel, args),
    send: (channel, ...args) => { void ws.rpc(channel, args).catch(() => undefined); },
    sendSync: () => undefined,
    on: (channel, l) => ws.onRaw(channel, l),
    off: (channel, l) => ws.offRaw(channel, l),
    pathForFile: () => '',
    platform
  };

  const webOverrides: Record<string, any> = {
    // ── Config ──
    getConfig: () => apiFetch('/api/config'),
    updateConfig: (p: any) => patch('/api/config', p).then(() => apiFetch('/api/config')),
    ensureHarnessHome: (path: string) => post('/api/config/harness-home', { path }),
    folderState: (path: string) => post('/api/config/folder-state', { path }),
    onConfigChanged: (cb: Listener) => ws.on('config:changed', cb),

    // ── PTY / Terminal (RPC via registerPtyIpc; keep scrollback-aware onPtyData + onPtyExit) ──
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

    // ── Memory & Knowledge ──
    memoryStatus: () => apiFetch('/api/memory/status'),
    searchMemory: (query: string, wing?: string) => post('/api/memory/search', { query, wing }),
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

    // Git and filesystem go through the shared handlers (src/main/ipc/files.ts) over RPC, like the desktop app.

    // ── Desktop-only APIs: browser replacements (step 5) ──
    platformKind: 'web' as const,
    // Native folder dialog → in-page folder picker backed by the server's web:listFolders.
    chooseFolder: () => chooseFolderInBrowser((p) => ws.rpc('web:listFolders', [p])),
    // Same rule as the desktop app (https only); OS settings deep links can't open from a browser.
    openExternal: async (url: string) => {
      if (typeof url !== 'string' || !url.startsWith('https://')) return { ok: false, error: 'blocked url' };
      window.open(url, '_blank', 'noopener,noreferrer'); // returns null with noopener; can't detect a blocked popup
      return { ok: true };
    },
    // Notifications: the setting is saved like the desktop app; the browser asks for permission.
    setNotifications: async (v: boolean) => {
      if (v && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch { /* ignored */ }
      }
      return patch('/api/config', { notifications: v === true }).then(() => apiFetch('/api/config'));
    },
    // No such thing in a browser tab: answer honestly instead of erroring.
    setLoginItem: async () => false,
    confirmClose: async () => undefined,
    cancelClose: async () => undefined,
    onCloseRequested: () => () => undefined,
    sleepScreen: async () => '',
    realtimeHasOpenAiKey: async () => false,

    // ── DB / Command History ──
    historyPage: (req: any) =>
      apiFetch(`/api/db/command-history?${req?.agentId ? `agentId=${encodeURIComponent(req.agentId)}&` : ''}limit=${req?.limit ?? 50}`).then((rows) => ({ rows, hasMore: false })),
    historyAdd: (entry: { agentId: string; cwd?: string; text: string }) =>
      post('/api/db/command-history', entry),

    // ── Browser-safe window/UI overrides for Electron-only APIs ──
    platform,
    appInfo: () => apiFetch('/api/version').then((v) => ({ version: v.version ?? '0.6.0', changelog: '' })),
    windowChrome: {
      popupMenu: async () => ({ ok: false }),
      setControls: async () => ({ ok: false })
    },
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

  // Server notices (breaker stops, etc.) → browser notification when allowed; console otherwise.
  ws.on('notify', (n: { title?: string; body?: string } | undefined) => {
    if (!n?.title) return;
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(n.title, { body: n.body ?? '' });
      else console.info('[notice]', n.title, n.body ?? '');
    } catch { /* ignored */ }
  });

  (window as any).cth = { ...buildCthApi(transport), ...webOverrides };
  console.info('[web-bridge] Browser CthTransport installed on window.cth (no Proxy)');
}

installWebBridge();
export {};
