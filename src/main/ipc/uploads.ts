/**
 * Uploads: a dropped or picked file that has no path on this computer is saved by its bytes and
 * attached by PATH. Shared by Electron main and the web server (step 5). Moved verbatim from
 * src/main/index.ts; Electron's app.getPath('temp') is injected as deps.tempDir().
 * In the browser EVERY file has no path, so this is the browser's upload path
 * (renderer: components/fileAttachments.ts; wire: core/rpcWire.ts sends the bytes as base64).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IpcLike } from '../../core/ipcLike';

export interface UploadsIpcDeps {
  /** Electron: app.getPath('temp'); web: os.tmpdir(). */
  tempDir: () => string;
}

export function registerUploadsIpc(ipc: IpcLike, deps: UploadsIpcDeps): void {
  // Persist a dropped File that carried no resolvable path. macOS file-promise
  // sources (the Cmd Shift 5 screenshot thumbnail among them) can hand Chromium
  // the file's bytes without a stable path webUtils.getPathForFile can name, and
  // the message body needs a PATH the agent Reads. The renderer sends the bytes;
  // the copy written here is app-owned, so it also cannot vanish the way the
  // screencaptureui staging file under TemporaryItems does. (founder, 5 Sep 2026)
  const DROP_SAVE_MAX_BYTES = 64 * 1024 * 1024;
  ipc.handle('drop:saveFile', async (_evt, name: unknown, bytes: unknown) => {
    try {
      if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
        return { ok: false as const, error: 'no bytes' };
      }
      if (bytes.byteLength > DROP_SAVE_MAX_BYTES) {
        return { ok: false as const, error: 'file too large to persist' };
      }
      // The name names a file on the user's disk: strip separators and control
      // characters, keep the tail so the extension survives, never trust it raw.
      const raw = typeof name === 'string' && name ? name : 'drop';
      const safe = raw.replace(/[/\\]/g, '').replace(/[\u0000-\u001f]/g, '').slice(-80) || 'drop';
      const dir = join(deps.tempDir(), 'cth-drops');
      mkdirSync(dir, { recursive: true });
      const dest = join(dir, `${Date.now()}-${safe}`);
      writeFileSync(dest, bytes);
      return { ok: true as const, file: { path: dest, name: safe } };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : String(e) };
    }
  });
}
