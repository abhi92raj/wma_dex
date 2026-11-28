/**
 * Config, providerKey, customSecret, and folder:state IPC shared by Electron main and the web server (step 4.4.5).
 */
import type { IpcLike } from '../../core/ipcLike';
import { setAgentTokenCap, type HarnessConfig } from '../config';

export interface ConfigIpcDeps {
  /** Tell the windows/tabs the config changed (Electron: its config-written notifier; web: WS broadcast). */
  onChanged?: (cfg: HarnessConfig) => void;
  /** Shape the config a caller gets back (web server: redact secrets). Default: as is (desktop). */
  present?: (cfg: HarnessConfig) => unknown;
  /** App-specific side effects and secret-store operations behind shared channel names. */
  handlers?: Partial<Record<ConfigIpcChannel, (evt: any, ...args: any[]) => unknown>>;
}

export type ConfigIpcChannel =
  | 'config:get' | 'config:update' | 'config:setAgentMcp' | 'config:setAgentSkillOff'
  | 'config:setAgentCodexMemory' | 'config:skillsOffAtLaunch' | 'config:saveAvatar'
  | 'config:deleteAvatar' | 'config:ensureHome' | 'config:changeHome' | 'folder:state'
  | 'providerKey:set' | 'providerKey:has' | 'providerKey:clear'
  | 'customSecret:list' | 'customSecret:set' | 'customSecret:remove';

export function registerConfigIpc(ipc: IpcLike, deps: ConfigIpcDeps = {}): void {
  const h = deps.handlers ?? {};

  ipc.handle('config:setAgentTokenCap', (_evt, agentId: unknown, tokenCap: unknown) => {
    const cfg = setAgentTokenCap(agentId, tokenCap);
    deps.onChanged?.(cfg);
    return deps.present ? deps.present(cfg) : cfg;
  });

  if (h['config:get']) ipc.handle('config:get', (evt, ...args) => h['config:get']!(evt, ...args));
  if (h['config:update']) ipc.handle('config:update', (evt, ...args) => h['config:update']!(evt, ...args));
  if (h['config:setAgentMcp']) ipc.handle('config:setAgentMcp', (evt, ...args) => h['config:setAgentMcp']!(evt, ...args));
  if (h['config:setAgentSkillOff']) ipc.handle('config:setAgentSkillOff', (evt, ...args) => h['config:setAgentSkillOff']!(evt, ...args));
  if (h['config:setAgentCodexMemory']) ipc.handle('config:setAgentCodexMemory', (evt, ...args) => h['config:setAgentCodexMemory']!(evt, ...args));
  if (h['config:skillsOffAtLaunch']) ipc.handle('config:skillsOffAtLaunch', (evt, ...args) => h['config:skillsOffAtLaunch']!(evt, ...args));
  if (h['config:saveAvatar']) ipc.handle('config:saveAvatar', (evt, ...args) => h['config:saveAvatar']!(evt, ...args));
  if (h['config:deleteAvatar']) ipc.handle('config:deleteAvatar', (evt, ...args) => h['config:deleteAvatar']!(evt, ...args));
  if (h['config:ensureHome']) ipc.handle('config:ensureHome', (evt, ...args) => h['config:ensureHome']!(evt, ...args));
  if (h['config:changeHome']) ipc.handle('config:changeHome', (evt, ...args) => h['config:changeHome']!(evt, ...args));
  if (h['folder:state']) ipc.handle('folder:state', (evt, ...args) => h['folder:state']!(evt, ...args));
  if (h['providerKey:set']) ipc.handle('providerKey:set', (evt, ...args) => h['providerKey:set']!(evt, ...args));
  if (h['providerKey:has']) ipc.handle('providerKey:has', (evt, ...args) => h['providerKey:has']!(evt, ...args));
  if (h['providerKey:clear']) ipc.handle('providerKey:clear', (evt, ...args) => h['providerKey:clear']!(evt, ...args));
  if (h['customSecret:list']) ipc.handle('customSecret:list', (evt, ...args) => h['customSecret:list']!(evt, ...args));
  if (h['customSecret:set']) ipc.handle('customSecret:set', (evt, ...args) => h['customSecret:set']!(evt, ...args));
  if (h['customSecret:remove']) ipc.handle('customSecret:remove', (evt, ...args) => h['customSecret:remove']!(evt, ...args));
}
