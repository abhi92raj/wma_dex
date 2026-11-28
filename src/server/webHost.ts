/**
 * THE WEB SERVER'S OFFICE HOST.
 *
 * Replaces src/main/electronHost.ts for the standalone web server.
 * Implements the OfficeHost interface (src/core/host.ts) by routing
 * floor events through WebSocket broadcast instead of Electron IPC.
 */
import type { OfficeHost } from '../core/host';
import { readConfig } from '../main/config';
import type { WsBroadcaster } from './wsServer';

import { APP_VERSION } from './serverPaths';

export function createWebHost(wiring: {
  /** Broadcast a floor event to all connected WebSocket clients. */
  broadcaster: WsBroadcaster;
  /** Send a notification to connected clients. */
  notify: (title: string, body: string) => void;
}): OfficeHost {
  return {
    version: APP_VERSION,
    packaged: false, // A web server is always a "dev" run
    harnessHome: () => readConfig().harnessHome,
    readConfig,
    emit: (channel, payload) => {
      return wiring.broadcaster.broadcast(channel, payload);
    },
    notify: (title, body) => wiring.notify(title, body)
  };
}
