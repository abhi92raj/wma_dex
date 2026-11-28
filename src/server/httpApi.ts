/**
 * HTTP API server for Munder Difflin web mode.
 *
 * Provides REST endpoints that replace the Electron IPC preload bridge.
 * Routes are organized by domain (agents, config, hive, git, fs, etc.)
 * matching the groups in the preload contract.
 *
 * Uses Node's built-in `http` module with a minimal router — no Express
 * dependency needed. The API is JSON-in, JSON-out for all routes.
 */
import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { URL } from 'node:url';
import { extractHttpToken, isAllowedHost, isAllowedOrigin, tokensEqual } from './security';

export type RouteHandler = (
  req: IncomingMessage,
  res: ServerResponse,
  params: Record<string, string>,
  body: unknown
) => Promise<unknown>;

interface Route {
  method: string;
  pattern: RegExp;
  paramNames: string[];
  handler: RouteHandler;
}

export class HttpApi {
  private routes: Route[] = [];
  private server: Server | null = null;
  private apiToken: string | null = null;
  private apiPort = 3001;

  configureSecurity(opts: { apiToken: string; port: number }): void {
    this.apiToken = opts.apiToken;
    this.apiPort = opts.port;
  }

  /** Register a GET route. */
  get(path: string, handler: RouteHandler): void {
    this.addRoute('GET', path, handler);
  }

  /** Register a POST route. */
  post(path: string, handler: RouteHandler): void {
    this.addRoute('POST', path, handler);
  }

  /** Register a PUT route. */
  put(path: string, handler: RouteHandler): void {
    this.addRoute('PUT', path, handler);
  }

  /** Register a PATCH route. */
  patch(path: string, handler: RouteHandler): void {
    this.addRoute('PATCH', path, handler);
  }

  /** Register a DELETE route. */
  delete(path: string, handler: RouteHandler): void {
    this.addRoute('DELETE', path, handler);
  }

  private addRoute(method: string, path: string, handler: RouteHandler): void {
    // Convert /api/agents/:id to a regex with named groups
    const paramNames: string[] = [];
    const pattern = path.replace(/:([a-zA-Z_]+)/g, (_, name) => {
      paramNames.push(name);
      return '([^/]+)';
    });
    this.routes.push({
      method,
      pattern: new RegExp(`^${pattern}$`),
      paramNames,
      handler
    });
  }

  /** Create and start the HTTP server. */
  listen(port: number, host = '127.0.0.1'): Promise<Server> {
    return new Promise((resolve, reject) => {
      const server = createServer((req, res) => this.handleRequest(req, res));
      this.server = server;
      server.on('error', reject);
      server.listen(port, host, () => {
        console.log(`[http] API server listening on http://${host}:${port}`);
        resolve(server);
      });
    });
  }

  /** Get the underlying HTTP server (for WS attachment). */
  getServer(): Server | null {
    return this.server;
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin, this.apiPort)) {
      this.sendError(res, 403, 'Forbidden origin');
      return;
    }
    if (this.apiToken && !isAllowedHost(req.headers.host, this.apiPort)) {
      this.sendError(res, 403, 'Forbidden host');
      return;
    }

    // CORS headers for allowed browser origins
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host || `127.0.0.1:${this.apiPort}`}`);
    const pathname = url.pathname;

    // Health check (unauthenticated)
    if (pathname === '/api/health' && req.method === 'GET') {
      this.sendJson(res, 200, { ok: true, version: require('../../package.json').version });
      return;
    }

    // Session token enforcement for all API routes
    if (this.apiToken && !tokensEqual(extractHttpToken(req), this.apiToken)) {
      this.sendError(res, 401, 'Unauthorized');
      return;
    }

    // Content-Type enforcement for mutating requests with non-empty body
    if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
      const len = Number(req.headers['content-length'] ?? 0);
      const hasBody = len > 0 || Boolean(req.headers['transfer-encoding']);
      const ct = (req.headers['content-type'] ?? '').toLowerCase();
      if (hasBody && !ct.startsWith('application/json')) {
        this.sendError(res, 415, 'Unsupported Media Type: expected application/json');
        return;
      }
    }

    // Find matching route
    for (const route of this.routes) {
      if (req.method !== route.method) continue;
      const match = pathname.match(route.pattern);
      if (!match) continue;

      // Extract URL params
      const params: Record<string, string> = {};
      route.paramNames.forEach((name, i) => {
        params[name] = decodeURIComponent(match[i + 1]);
      });

      // Parse body for POST/PUT/PATCH
      let body: unknown = null;
      if (req.method !== 'GET' && req.method !== 'DELETE') {
        try {
          body = await this.readBody(req);
        } catch {
          this.sendError(res, 400, 'Invalid JSON body');
          return;
        }
      }

      // Add query string params
      for (const [key, value] of url.searchParams) {
        if (!(key in params)) params[key] = value;
      }

      try {
        const result = await route.handler(req, res, params, body);
        // If the handler already sent a response, don't send again
        if (res.writableEnded) return;
        this.sendJson(res, 200, result);
      } catch (err) {
        if (res.writableEnded) return;
        console.error(`[http] ${req.method} ${pathname} error:`, err);
        this.sendError(res, 500, err instanceof Error ? err.message : 'Internal server error');
      }
      return;
    }

    // Health check
    if (pathname === '/api/health') {
      this.sendJson(res, 200, { ok: true, version: require('../../package.json').version });
      return;
    }

    this.sendError(res, 404, `Not found: ${pathname}`);
  }

  private readBody(req: IncomingMessage): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let bytes = 0;
      req.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 10 * 1024 * 1024) { // 10MB limit
          reject(new Error('Request body too large'));
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text) { resolve(null); return; }
        try { resolve(JSON.parse(text)); }
        catch { reject(new Error('Invalid JSON')); }
      });
      req.on('error', reject);
    });
  }

  private sendJson(res: ServerResponse, status: number, data: unknown): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data));
  }

  private sendError(res: ServerResponse, status: number, message: string): void {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: message }));
  }

  /** Graceful shutdown. */
  close(): Promise<void> {
    return new Promise((resolve) => {
      this.server?.close(() => resolve());
    });
  }
}
