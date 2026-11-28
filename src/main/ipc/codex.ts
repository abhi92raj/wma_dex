/** Codex project-folder approval IPC shared by the server transport. */
import type { IpcLike } from '../../core/ipcLike';

export interface CodexApprovalDeps {
  allowHeld: (id: string) => Promise<unknown> | unknown;
  held: (id: string) => unknown | null;
  waiting: () => unknown[];
  allowWaiting: (folder: string) => { ok: boolean; error?: string };
  allowed: () => string[];
  withdraw: (folder: string) => string[];
}

export function registerCodexIpc(ipc: IpcLike, deps: CodexApprovalDeps): void {
  ipc.handle('codex:allowFolder', (_evt, id: unknown) =>
    typeof id === 'string' ? deps.allowHeld(id) : { ok: false, error: 'invalid id' });
  ipc.handle('codex:waitingFolders', () => deps.waiting());
  ipc.handle('codex:allowWaitingFolder', (_evt, folder: unknown) =>
    typeof folder === 'string' ? deps.allowWaiting(folder) : { ok: false, error: 'not-waiting' });
  ipc.handle('codex:heldFolders', (_evt, id: unknown) =>
    typeof id === 'string' ? deps.held(id) : null);
  ipc.handle('codex:allowedFolders', () => deps.allowed());
  ipc.handle('codex:withdrawFolder', (_evt, folder: unknown) =>
    deps.withdraw(typeof folder === 'string' ? folder : ''));
}
