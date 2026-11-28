/**
 * The browser ↔ server RPC wire format (src/renderer/src/api/client.ts ↔ src/server/ipcRegistry.ts).
 *
 * Electron IPC carries values JSON cannot. Two matter to handlers shared with the desktop app, so
 * each top-level argument is tagged and restored on the server before the handler runs:
 *  - `undefined` (JSON would send `null`): setAgentTokenCap(id, undefined) clears a cap, while null
 *    is invalid — and some handlers use null on purpose, so real nulls pass untouched.
 *  - `Uint8Array` (JSON would send `{"0":…}`): drop:saveFile receives a dropped file's bytes and
 *    checks `instanceof Uint8Array`. Sent as base64.
 */
export const UNDEFINED_ARG = { $md: 'undefined' } as const;

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  let bin = '';
  const CHUNK = 0x8000; // keep String.fromCharCode's argument list small
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(b64, 'base64'));
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const tagOf = (a: unknown): string | null =>
  a && typeof a === 'object' && !Array.isArray(a) && typeof (a as { $md?: unknown }).$md === 'string' ? (a as { $md: string }).$md : null;

export function encodeArgs(args: unknown[]): unknown[] {
  return args.map((a) => {
    if (a === undefined) return UNDEFINED_ARG;
    if (a instanceof Uint8Array) return { $md: 'bytes', b64: toBase64(a) };
    return a;
  });
}

export function decodeArgs(args: unknown[]): unknown[] {
  return args.map((a) => {
    const tag = tagOf(a);
    if (tag === 'undefined' && Object.keys(a as object).length === 1) return undefined;
    if (tag === 'bytes' && typeof (a as { b64?: unknown }).b64 === 'string' && Object.keys(a as object).length === 2) {
      return fromBase64((a as { b64: string }).b64);
    }
    return a;
  });
}
