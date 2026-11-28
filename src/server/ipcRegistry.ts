/**
 * Server-side `ipcMain`-compatible registry backed by `MdWebSocketServer`.
 *
 * Allows shared handler modules (`src/main/ipc/<group>.ts`) to register
 * identical channel handlers on both Electron (`ipcMain`) and the Node web
 * server (`IpcRegistry`).
 */
import type { PtyOwner } from '../core/host';
import type { IpcLike } from '../core/ipcLike';
import type { MdWebSocketServer } from './wsServer';
import { decodeArgs } from '../core/rpcWire';

export type { IpcLike };
export type IpcEvt = { sender: PtyOwner; clientId: string };

export class IpcRegistry implements IpcLike {
  private registered = new Set<string>();

  constructor(private readonly ws: MdWebSocketServer) {}

  handle(channel: string, fn: (evt: IpcEvt, ...args: any[]) => unknown): void {
    this.registered.add(channel);
    this.ws.handle(channel, async (params, clientId) => {
      const sender = this.ws.ownerFor(clientId) ?? this.ws.broadcastOwner();
      const evt: IpcEvt = { sender, clientId };
      const args = decodeArgs(Array.isArray(params) ? params : params === undefined ? [] : [params]);
      return fn(evt, ...args);
    });
  }

  on(channel: string, fn: (evt: IpcEvt, ...args: any[]) => void): void {
    this.handle(channel, (evt, ...args) => {
      fn(evt, ...args);
      return undefined;
    });
  }

  removeHandler(channel: string): void {
    this.registered.delete(channel);
    this.ws.removeHandler(channel);
  }

  channels(): string[] {
    return Array.from(this.registered);
  }
}
