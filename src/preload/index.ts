import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { buildCthApi } from './cthApi';

export * from './cthApi';

const api = {
  ...buildCthApi({
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    send: (channel, ...args) => ipcRenderer.send(channel, ...args),
    sendSync: (channel, ...args) => ipcRenderer.sendSync(channel, ...args),
    on: (channel, listener) => ipcRenderer.on(channel, listener as any),
    off: (channel, listener) => ipcRenderer.removeListener(channel, listener as any),
    pathForFile: (file) => webUtils.getPathForFile(file),
    platform: process.platform
  }),
  trackMessageSent: (surface: 'terminal' | 'composer'): Promise<void> =>
    ipcRenderer.invoke('analytics:messageSent', surface).then(() => undefined, () => undefined)
};

contextBridge.exposeInMainWorld('cth', api);
