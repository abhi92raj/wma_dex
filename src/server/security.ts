/**
 * Shared HTTP & WebSocket security checks for local-first server mode:
 *   - Loopback bind guard
 *   - Origin & Host checks (DNS-rebinding & CSRF protection)
 *   - Timing-safe session token verification (Bearer header, cookie, or WS query)
 */
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1';
}

export function isAllowedOrigin(origin: string | undefined, apiPort: number): boolean {
  if (!origin) return true; // Non-browser / same-origin curl/node requests omit Origin
  const allowed = new Set([
    `http://127.0.0.1:${apiPort}`,
    `http://localhost:${apiPort}`
  ]);
  if (process.env.NODE_ENV !== 'production') {
    allowed.add('http://127.0.0.1:3000');
    allowed.add('http://localhost:3000');
  }
  return allowed.has(origin);
}

export function isAllowedHost(hostHeader: string | undefined, apiPort: number): boolean {
  if (!hostHeader) return false;
  const h = hostHeader.trim().toLowerCase();
  if (h === `127.0.0.1:${apiPort}` || h === `localhost:${apiPort}`) return true;
  if (process.env.NODE_ENV !== 'production' && (h === '127.0.0.1:3000' || h === 'localhost:3000')) {
    return true;
  }
  return false;
}

export function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === 'md_token') return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export function parseBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const m = authHeader.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

export function tokensEqual(a: string | null | undefined, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export function extractHttpToken(req: IncomingMessage): string | null {
  return parseBearerToken(req.headers.authorization) ?? parseCookieToken(req.headers.cookie);
}
