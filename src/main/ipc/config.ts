/**
 * Config IPC shared by Electron main and the web server (step 4.4.5, first part).
 *
 * `config:setAgentTokenCap` was called by the preload (cthApi.setAgentTokenCap — Add Agent and the
 * Command Center cap editor) but had NO handler in the desktop app either, so setting a cap failed.
 * The write itself (`setAgentTokenCap` in ../config) already existed and validates its input
 * (test/agent-token-cap.test.cjs); invalid input rejects the call.
 */
import type { IpcLike } from '../../core/ipcLike';
import { setAgentTokenCap, type HarnessConfig } from '../config';

export interface ConfigIpcDeps {
  /** Tell the windows/tabs the config changed (Electron: its config-written notifier; web: WS broadcast). */
  onChanged?: (cfg: HarnessConfig) => void;
  /** Shape the config a caller gets back (web server: redact secrets). Default: as is (desktop). */
  present?: (cfg: HarnessConfig) => unknown;
}

export function registerConfigIpc(ipc: IpcLike, deps: ConfigIpcDeps = {}): void {
  ipc.handle('config:setAgentTokenCap', (_evt, agentId: unknown, tokenCap: unknown) => {
    const cfg = setAgentTokenCap(agentId, tokenCap);
    deps.onChanged?.(cfg);
    return deps.present ? deps.present(cfg) : cfg;
  });
}
