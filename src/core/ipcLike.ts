/**
 * Minimal Electron `ipcMain` subset shared by Electron main (`ipcMain`) and
 * the web server (`IpcRegistry`).
 */
export interface IpcLike {
  handle(channel: string, listener: (event: any, ...args: any[]) => any): void;
  on(channel: string, listener: (event: any, ...args: any[]) => void): void;
  removeHandler(channel: string): void;
}
