/**
 * Shared IPC handlers for `pty:*`, `terminal:*`, and `session:*`.
 * Registered by BOTH Electron main (`ipcMain`) and the web server (`IpcRegistry`).
 */
import { spawn } from 'node:child_process';
import type { IpcLike } from '../../core/ipcLike';
import type { PtyOwner } from '../../core/host';
import type { AgentSpawnOptions, SpawnResult } from '../../core/spawnAgent';
import type { PtyManager } from '../pty';
import type { HiveManager } from '../hive';
import { resolveSessionCwd } from '../transcript';
import { reasonFromRenderer, type TeardownReason } from '../../shared/worktreeFate';

export interface PtyIpcDeps {
  ptyManager: PtyManager;
  hive: HiveManager;
  ptyToAgent: Map<string, string>;
  readRosterAgents?: () => Array<{ id: string; ptyId?: string }>;
  resolveOwner?: (evt: { sender?: PtyOwner }) => PtyOwner | null;
  spawnAgent: (opts: AgentSpawnOptions, owner: PtyOwner | null) => Promise<SpawnResult>;
  onWriteData?: (id: string, data: string) => void;
  wakeAgentDemand?: (agentId: string) => Promise<void>;
  onKillTeardown?: (id: string, reason: TeardownReason) => void;
  onProbeReply?: (id: unknown, msg: unknown) => void;
  submitPty?: (req: Record<string, unknown>) => Promise<unknown>;
  withdrawPty?: (ref: string) => boolean;
}

export function registerPtyIpc(ipc: IpcLike, deps: PtyIpcDeps): void {
  const { ptyManager, hive, ptyToAgent } = deps;

  ipc.handle('pty:spawn', async (evt, opts: AgentSpawnOptions) => {
    if (!opts || typeof opts.id !== 'string' || typeof opts.cwd !== 'string' || typeof opts.command !== 'string') {
      return { ok: false, error: 'invalid SpawnOptions' };
    }
    const owner = deps.resolveOwner ? deps.resolveOwner(evt) : (evt?.sender ?? null);
    return deps.spawnAgent(opts, owner);
  });

  ipc.handle('pty:write', async (_evt, id: string, data: string, wake = true) => {
    if (typeof id !== 'string' || typeof data !== 'string') return { ok: false, error: 'invalid args' };
    deps.onWriteData?.(id, data);
    const agentId = ptyToAgent.get(id)
      ?? Object.values(hive.registry().agents).find((a) => a.id === id)?.id
      ?? deps.readRosterAgents?.().find((a) => a.ptyId === id)?.id;
    if (agentId && data && wake && deps.wakeAgentDemand) {
      await deps.wakeAgentDemand(agentId);
    }
    return ptyManager.write(id, data);
  });

  ipc.handle('pty:resize', (_evt, id: string, cols: number, rows: number) => {
    if (typeof id !== 'string' || typeof cols !== 'number' || typeof rows !== 'number') return { ok: false, error: 'invalid args' };
    return ptyManager.resize(id, cols, rows);
  });

  ipc.handle('pty:redraw', (_evt, id: string) => {
    if (typeof id !== 'string') return { ok: false, error: 'invalid id' };
    return ptyManager.redraw(id);
  });

  ipc.handle('pty:kill', (_evt, id: string, why?: unknown) => {
    if (typeof id !== 'string') return { ok: false, error: 'invalid id' };
    const reason = reasonFromRenderer(why);
    const res = ptyManager.kill(id);
    deps.onKillTeardown?.(id, reason);
    return res;
  });

  ipc.handle('pty:list', () => ptyManager.list());

  ipc.on('terminal:probe:reply', (_evt, msg: { id?: unknown } | undefined) => {
    deps.onProbeReply?.(msg?.id, msg);
  });

  ipc.handle('pty:submit', async (_evt, req: unknown) => {
    const r = (req ?? {}) as Record<string, unknown>;
    if (!deps.submitPty) return { ok: false, error: 'pty:submit not available' };
    return deps.submitPty(r);
  });

  ipc.handle('pty:withdraw', (_evt, ref: unknown) => {
    if (typeof ref !== 'string' || !ref || !deps.withdrawPty) return false;
    return deps.withdrawPty(ref);
  });

  ipc.handle('session:resolveCwd', (_evt, sessionId: unknown) =>
    (typeof sessionId === 'string' ? resolveSessionCwd(sessionId) : null));

  ipc.handle('terminal:openAtFolder', async (_evt, cwd: unknown) => {
    if (typeof cwd !== 'string' || cwd.length === 0) return { ok: false, error: 'invalid cwd' };
    return new Promise<{ ok: boolean; error?: string }>((resolve) => {
      const cmd = process.platform === 'win32'
        ? { file: 'cmd.exe', args: ['/c', 'start', '', '/d', cwd, 'cmd.exe'] }
        : process.platform === 'darwin'
          ? { file: 'open', args: ['-a', 'Terminal', cwd] }
          : { file: 'x-terminal-emulator', args: ['--working-directory', cwd] };
      const p = spawn(cmd.file, cmd.args);
      let err = '';
      p.stderr?.on('data', (d) => { err += d.toString(); });
      p.on('error', (e) => resolve({ ok: false, error: e.message }));
      p.on('close', (code) => {
        if (code === 0) resolve({ ok: true });
        else resolve({ ok: false, error: err.trim() || `${cmd.file} exited ${code}` });
      });
    });
  });
}
