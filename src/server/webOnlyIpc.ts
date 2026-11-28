/**
 * Web-only RPC channels: things the browser needs that the desktop app gets from Electron
 * (native dialogs). Registered only on the server; never in cthApi.ts, so the IPC coverage test
 * is unaffected. Behind the same token + Origin checks as every other WS call (decision D4:
 * the server is local only).
 */
import { readdirSync, statSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, parse } from 'node:path';
import type { IpcRegistry } from './ipcRegistry';

export interface FolderListing {
  ok: true;
  path: string;
  parent: string | null;
  home: string;
  /** Windows drive roots that exist (C:\, D:\ …); empty elsewhere. */
  roots: string[];
  folders: Array<{ name: string; path: string }>;
}

function driveRoots(): string[] {
  if (process.platform !== 'win32') return ['/'];
  const out: string[] = [];
  for (let c = 67; c <= 90; c++) { // C..Z
    const r = `${String.fromCharCode(c)}:\\`;
    try { if (existsSync(r)) out.push(r); } catch { /* skip */ }
  }
  return out;
}

export function listFolders(input?: unknown): FolderListing | { ok: false; error: string } {
  const home = homedir();
  const raw = typeof input === 'string' && input.trim() ? input.trim() : home;
  if (raw.length > 4096 || raw.includes('\0')) return { ok: false, error: 'bad path' };
  const expanded = raw === '~' ? home : raw.startsWith('~/') || raw.startsWith('~\\') ? join(home, raw.slice(2)) : raw;
  const abs = resolve(expanded);
  let st;
  try { st = statSync(abs); } catch { return { ok: false, error: `Folder not found: ${abs}` }; }
  if (!st.isDirectory()) return { ok: false, error: `Not a folder: ${abs}` };
  let names: string[] = [];
  try {
    names = readdirSync(abs, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !/^\$|^System Volume Information$/i.test(d.name))
      .map((d) => d.name)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  } catch (e) {
    return { ok: false, error: `Can't open ${abs}: ${e instanceof Error ? e.message : String(e)}` };
  }
  const isRoot = parse(abs).root === abs;
  return {
    ok: true,
    path: abs,
    parent: isRoot ? null : dirname(abs),
    home,
    roots: driveRoots(),
    folders: names.slice(0, 2000).map((name) => ({ name, path: join(abs, name) }))
  };
}

export function registerWebOnlyIpc(ipc: IpcRegistry): void {
  ipc.handle('web:listFolders', (_evt, p: unknown) => listFolders(p));
}
