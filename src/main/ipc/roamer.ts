/** The Roamer's Settings test action, shared by the desktop app and the
 *  web server (the dummy roam: one immediate template-only roam, no model
 *  call, no budget spent — see src/main/roamer.ts). */
import type { IpcLike } from '../../core/ipcLike';
import type { RoamerTestResult } from '../roamer';

export interface RoamerIpcDeps {
  testRoam: () => Promise<RoamerTestResult>;
}

export function registerRoamerIpc(ipc: IpcLike, deps: RoamerIpcDeps): void {
  ipc.handle('roamer:test', () => deps.testRoam());
}
