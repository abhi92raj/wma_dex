/**
 * WebSocket server for Munder Difflin web mode.
 *
 * Replaces Electron's IPC event channels with WebSocket messaging.
 * Each connected client receives:
 *   - PTY data streams (pty:data:<id>)
 *   - Hook events (hook:<agentId>)
 *   - Hive events (hive:route, hive:contextUpdate, etc.)
 *   - Telemetry events (telemetry:event)
 *   - Config changes (config:changed)
 *   - Breaker state changes (breaker:changed)
 *   - Notifications (notify)
 *
 * Messages are JSON-encoded: { channel: string, payload: unknown[] } — payload is ALWAYS the
 * listener's argument array (see broadcast / broadcastArgs).
 */
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { URL } from 'node:url';
import type { HookSink } from '../main/hookSink';
import type { PtyOwner } from '../core/host';
import { isAllowedOrigin, parseCookieToken, tokensEqual } from './security';

/** Message envelope sent over WebSocket. */
export interface WsMessage {
  channel: string;
  payload: unknown;
}

/** Request envelope sent from client to server over WebSocket. */
export interface WsRequest {
  id: string;        // Client-generated request ID for correlation
  method: string;    // The API method to call
  params: unknown;   // Method parameters
}

/** Response envelope sent from server to client over WebSocket. */
export interface WsResponse {
  id: string;        // Echoed request ID
  result?: unknown;  // Success payload
  error?: string;    // Error message
}

/** Broadcast interface that the host and hook server use to push events. */
export interface WsBroadcaster {
  /**
   * Send ONE event argument to all clients. Wire rule: every event payload is the listener's
   * argument array, so this sends `[payload]` — a payload that is itself an array stays one argument.
   */
  broadcast(channel: string, payload: unknown): boolean;
  /** Send an event whose listener takes several arguments (sent as-is as the argument array). */
  broadcastArgs(channel: string, args: unknown[]): boolean;
  /** Send a message to a specific client (by connection id). */
  send(clientId: string, channel: string, payload: unknown): boolean;
  /** Number of connected clients. */
  clientCount(): number;
}

/** A WebSocket client that acts as a PtyOwner for terminal data routing. */
class WsClientOwner implements PtyOwner {
  constructor(private ws: WebSocket) {}

  send(channel: string, ...args: any[]): void {
    if (this.ws.readyState !== WebSocket.OPEN) return;
    const msg: WsMessage = { channel, payload: args };
    try { this.ws.send(JSON.stringify(msg)); } catch { /* client gone */ }
  }

  isDestroyed(): boolean {
    return this.ws.readyState !== WebSocket.OPEN;
  }
}

/** A HookSink that broadcasts to all connected WebSocket clients. */
class WsHookSink implements HookSink {
  constructor(private server: MdWebSocketServer) {}

  send(channel: string, ...args: unknown[]): void {
    this.server.broadcastArgs(channel, args);
  }
}

export class MdWebSocketServer implements WsBroadcaster {
  private wss: WebSocketServer | null = null;
  private clients = new Map<string, { ws: WebSocket; owner: WsClientOwner }>();
  private nextId = 1;
  /** Handlers for client requests (method → handler). */
  private handlers = new Map<string, (params: unknown, clientId: string) => Promise<unknown>>();

  /**
   * Attach the WebSocket server to an existing HTTP server.
   * This allows the same port to serve both REST and WS.
   */
  attach(httpServer: HttpServer, security?: { apiToken: string; port: number }): void {
    this.wss = new WebSocketServer({ noServer: true });
    this.wss.on('connection', (ws) => this.onConnection(ws));

    httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const url = new URL(req.url ?? '/', `http://${req.headers.host || '127.0.0.1'}`);
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      if (security) {
        if (!isAllowedOrigin(req.headers.origin, security.port)) {
          socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
          socket.destroy();
          return;
        }
        const qToken = url.searchParams.get('token');
        const cToken = parseCookieToken(req.headers.cookie);
        if (!tokensEqual(qToken ?? cToken, security.apiToken)) {
          socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
          socket.destroy();
          return;
        }
      }
      this.wss!.handleUpgrade(req, socket, head, (ws) => {
        this.wss!.emit('connection', ws, req);
      });
    });
    console.log('[ws] WebSocket server attached at /ws');
  }

  /** Register an RPC handler for a method name. */
  handle(method: string, handler: (params: unknown, clientId: string) => Promise<unknown>): void {
    this.handlers.set(method, handler);
  }

  /** Unregister an RPC handler for a method name. */
  removeHandler(method: string): void {
    this.handlers.delete(method);
  }

  private onConnection(ws: WebSocket): void {
    const id = `ws-${this.nextId++}`;
    const owner = new WsClientOwner(ws);
    this.clients.set(id, { ws, owner });
    console.log(`[ws] Client connected: ${id} (total: ${this.clients.size})`);

    // Send a welcome message with the client's ID
    const welcome: WsMessage = { channel: 'connected', payload: [{ clientId: id }] };
    ws.send(JSON.stringify(welcome));

    ws.on('message', (raw: RawData) => this.onMessage(id, raw));
    ws.on('close', () => {
      this.clients.delete(id);
      console.log(`[ws] Client disconnected: ${id} (total: ${this.clients.size})`);
    });
    ws.on('error', (err) => {
      console.error(`[ws] Client error ${id}:`, err.message);
    });
  }

  private async onMessage(clientId: string, raw: RawData): Promise<void> {
    let req: WsRequest;
    try {
      req = JSON.parse(raw.toString());
    } catch {
      return; // Ignore malformed messages
    }
    if (!req.id || !req.method) return;

    const handler = this.handlers.get(req.method);
    const client = this.clients.get(clientId);
    if (!client) return;

    if (!handler) {
      const resp: WsResponse = { id: req.id, error: `Unknown method: ${req.method}` };
      client.ws.send(JSON.stringify(resp));
      return;
    }

    try {
      const result = await handler(req.params, clientId);
      const resp: WsResponse = { id: req.id, result };
      client.ws.send(JSON.stringify(resp));
    } catch (err) {
      const resp: WsResponse = { id: req.id, error: err instanceof Error ? err.message : String(err) };
      client.ws.send(JSON.stringify(resp));
    }
  }

  // ─── WsBroadcaster implementation ─────────────────────────────────────

  broadcast(channel: string, payload: unknown): boolean {
    return this.broadcastArgs(channel, [payload]);
  }

  broadcastArgs(channel: string, args: unknown[]): boolean {
    if (this.clients.size === 0) return false;
    const msg = JSON.stringify({ channel, payload: args } as WsMessage);
    let sent = false;
    for (const [, { ws }] of this.clients) {
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(msg); sent = true; } catch { /* client gone */ }
      }
    }
    return sent;
  }

  send(clientId: string, channel: string, payload: unknown): boolean {
    const client = this.clients.get(clientId);
    if (!client || client.ws.readyState !== WebSocket.OPEN) return false;
    const msg = JSON.stringify({ channel, payload: [payload] } as WsMessage);
    try { client.ws.send(msg); return true; } catch { return false; }
  }

  clientCount(): number {
    return this.clients.size;
  }

  // ─── Integration points ───────────────────────────────────────────────

  /** Get a PtyOwner for a specific client (terminal data routing). */
  ownerFor(clientId: string): PtyOwner | null {
    return this.clients.get(clientId)?.owner ?? null;
  }

  /** Get a PtyOwner that broadcasts to ALL clients (for agents started by the server). */
  broadcastOwner(onSend?: (channel: string, ...args: any[]) => void): PtyOwner {
    return {
      send: (channel: string, ...args: any[]) => {
        onSend?.(channel, ...args);
        this.broadcastArgs(channel, args);
      },
      isDestroyed: () => false
    };
  }

  /** Get a HookSink that broadcasts to all clients. */
  hookSink(): HookSink {
    return new WsHookSink(this);
  }

  /** Graceful shutdown. */
  close(): void {
    for (const [, { ws }] of this.clients) {
      try { ws.close(1001, 'Server shutting down'); } catch { /* noop */ }
    }
    this.clients.clear();
    this.wss?.close();
  }
}
