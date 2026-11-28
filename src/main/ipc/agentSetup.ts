/** Browser/server counterparts for CLI install and sign-in setup actions. */
import type { IpcLike } from '../../core/ipcLike';

export interface AgentSetupIpcDeps {
  install: (id: string) => Promise<unknown>;
  missingState: (id: string) => unknown | null;
  setupState: (id: string) => unknown | null;
  start: (id: string, mode?: unknown) => Promise<unknown> | unknown;
  login: (id: string) => Promise<unknown> | unknown;
  manual: (id: string) => Promise<unknown> | unknown;
  loginAction: (payload: unknown) => Promise<unknown>;
}

export function registerAgentSetupIpc(ipc: IpcLike, deps: AgentSetupIpcDeps): void {
  ipc.handle('pty:installCli', (_evt, id: unknown) => typeof id === 'string'
    ? deps.install(id) : { ok: false, error: 'invalid id' });
  ipc.handle('pty:cliMissingState', (_evt, id: unknown) => typeof id === 'string' ? deps.missingState(id) : null);
  ipc.handle('pty:cliSetupState', (_evt, id: unknown) => typeof id === 'string' ? deps.setupState(id) : null);
  ipc.handle('pty:cliSetupStart', (_evt, id: unknown, mode?: unknown) => typeof id === 'string'
    ? deps.start(id, mode) : { ok: false, error: 'invalid id' });
  ipc.handle('pty:cliSetupLogin', (_evt, id: unknown) => typeof id === 'string'
    ? deps.login(id) : { ok: false, error: 'invalid id' });
  ipc.handle('pty:cliSetupManual', (_evt, id: unknown) => typeof id === 'string'
    ? deps.manual(id) : { ok: false, error: 'invalid id' });
  ipc.handle('pty:loginAct', (_evt, payload: unknown) => deps.loginAction(payload));
}
