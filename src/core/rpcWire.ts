/**
 * The browser ↔ server RPC wire format (src/renderer/src/api/client.ts ↔ src/server/ipcRegistry.ts).
 *
 * Electron IPC keeps `undefined` arguments; JSON turns them into `null`. Handlers shared with the
 * desktop app tell the two apart (e.g. setAgentTokenCap(id, undefined) clears a cap, null is invalid;
 * some handlers use null on purpose). So the browser sends each top-level `undefined` argument as
 * this sentinel and the server turns it back into `undefined` before calling the handler.
 */
export const UNDEFINED_ARG = { $md: 'undefined' } as const;

export function encodeArgs(args: unknown[]): unknown[] {
  return args.map((a) => (a === undefined ? UNDEFINED_ARG : a));
}

export function decodeArgs(args: unknown[]): unknown[] {
  return args.map((a) =>
    a && typeof a === 'object' && !Array.isArray(a) && (a as { $md?: unknown }).$md === 'undefined' && Object.keys(a).length === 1
      ? undefined
      : a);
}
