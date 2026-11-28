/**
 * Shared IPC handlers for `control:*` channels (9 channels).
 * Registered by BOTH Electron main (`ipcMain`) and the web server (`IpcRegistry`).
 */
import type { IpcLike } from '../../core/ipcLike';
import type { OfficeHost } from '../../core/host';
import type { ControlRegistry } from '../control';
import { readConfig, writeConfig } from '../config';

export interface ControlIpcDeps {
  host: OfficeHost;
  control: ControlRegistry;
  steer?: (agentId: string, text: string) => void;
}

export function registerControlIpc(ipc: IpcLike, deps: ControlIpcDeps): void {
  const { host, control } = deps;

  ipc.handle('control:setBreakerState', (_evt, state: unknown) => {
    try { host.emit('control:breakerState', state); } catch { /* window/clients gone */ }
    return { ok: true };
  });

  ipc.handle('control:pause', (_evt, agentId: unknown, on: unknown) => {
    if (typeof agentId !== 'string') return null;
    control.pause(agentId, on === true);
    return control.snapshot(agentId);
  });

  ipc.handle('control:autoDelivery', (_evt, agentId: unknown, paused: unknown) => {
    if (typeof agentId !== 'string') return null;
    const on = paused === true;
    control.pauseAutoDelivery(agentId, on);
    const current = new Set(readConfig().autoDeliveryPausedAgents ?? []);
    if (on) current.add(agentId); else current.delete(agentId);
    writeConfig({ autoDeliveryPausedAgents: Array.from(current).sort() });
    return control.snapshot(agentId);
  });

  ipc.handle('control:resume', (_evt, agentId: unknown) => {
    if (typeof agentId !== 'string') return null;
    control.resume(agentId);
    return control.snapshot(agentId);
  });

  ipc.handle('control:gateTool', (_evt, agentId: unknown, tool: unknown, on: unknown) => {
    if (typeof agentId !== 'string' || typeof tool !== 'string') return null;
    control.gateTool(agentId, tool, on === true);
    return control.snapshot(agentId);
  });

  ipc.handle('control:steer', (_evt, agentId: unknown, text: unknown) => {
    if (typeof agentId !== 'string' || typeof text !== 'string') return null;
    if (deps.steer) deps.steer(agentId, text);
    else control.steer(agentId, text);
    return control.snapshot(agentId);
  });

  ipc.handle('control:halt', (_evt, agentId: unknown) => {
    if (typeof agentId !== 'string') return null;
    control.halt(agentId);
    return control.snapshot(agentId);
  });

  ipc.handle('control:unhalt', (_evt, agentId: unknown) => {
    if (typeof agentId !== 'string') return null;
    control.unhalt(agentId);
    return control.snapshot(agentId);
  });

  ipc.handle('control:snapshot', (_evt, agentId: unknown) =>
    (typeof agentId === 'string' ? control.snapshot(agentId) : null));
}
