/**
 * Files, git and tools IPC — shared by Electron main and the web server.
 * Moved verbatim from src/main/index.ts (step 4.4.8/4.4.9). The two Electron `shell` calls are
 * injected: `revealItem` (shell.showItemInFolder) and `trashItem` (shell.trashItem).
 */
import type { IpcLike } from '../../core/ipcLike';
import type { PtyManager } from '../pty';
import type { MemoryManager } from '../memory';
import {
  listDir, readFileText, readFileBinary, writeFileText, statAbs, searchInRoot, makeDirIn, createFileIn, renameIn,
  safeResolve, type SearchOptions
} from '../fs';
import {
  isRepo, mainRepoRoot, getBranch, getStatus, getLog, getBranches, getAheadBehind, getDiff, getLogGraph,
  getCommitFiles, getFileAtRev, compareRefs, listWorktrees, checkoutRef
} from '../git';
import { readToolsStatus } from '../toolsStatus';

export interface FilesIpcDeps {
  ptyManager: PtyManager;
  memory: MemoryManager;
  /** Show a path selected in the OS file manager (Electron: shell.showItemInFolder). */
  revealItem: (absPath: string) => void | Promise<void>;
  /** Move a path to the OS trash — never a permanent delete (Electron: shell.trashItem). */
  trashItem: (absPath: string) => Promise<void>;
}

export function registerFilesIpc(ipc: IpcLike, deps: FilesIpcDeps): void {
  /** Reveal a path in the OS file browser — Finder, Explorer, or whatever the
   *  Linux desktop registers. Backs ⌘-click on a terminal path we cannot open
   *  ourselves (an image, an archive, an unknown extension).
   *
   *  `showItemInFolder`, NEVER `shell.openPath`, for a file. The path arrives
   *  from agent output, and openPath hands an arbitrary file to its default
   *  application: a printed `installer.dmg` or `.desktop` would be one click from
   *  executing. Revealing only ever opens a file browser, so the worst an agent
   *  can achieve by printing a path is a window at a folder the user could
   *  already open themselves.
   *
   *  Directory packages such as macOS .app bundles can execute through
   *  openPath too. Every kind of path is selected in its parent instead. */
  ipc.handle('fs:revealPath', async (_evt, p: unknown) => {
    if (typeof p !== 'string' || !p.length || p.length > 4096 || p.includes('\0')) {
      return { ok: false, error: 'bad request' };
    }
    const st = await statAbs(p);
    if (!st.exists) return { ok: false, error: 'not found' };
    try {
      await deps.revealItem(st.path);
      return { ok: true };
    } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  });

  /**
   * Delete means TRASH, and it is not a policy this handler is free to revisit.
   *
   * `shell.trashItem` puts the path in the OS bin, where the person who deleted
   * the wrong thing can get it back with the gesture they already know. An
   * `unlink` here would be the app permanently destroying a file on behalf of a
   * click in a tree — and the tree is one row tall, so the click that deletes
   * the file is one pixel from the click that opens it.
   */
  ipc.handle('fs:trash', async (_evt, root: unknown, rel: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string') return { ok: false, error: 'invalid args' };
    if (!rel.trim() || rel.includes('\0')) return { ok: false, error: 'invalid args' };
    const abs = await safeResolve(root, rel);
    if (!abs) return { ok: false, error: 'path escapes root' };
    // Trashing the root itself would take the workspace with it.
    if (abs === await safeResolve(root, '')) return { ok: false, error: 'that is the workspace itself' };
    try {
      await deps.trashItem(abs);
      return { ok: true as const, path: abs };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });

  ipc.handle('tools:status', () => readToolsStatus(deps.memory));

  ipc.handle('fs:listDir', (_evt, root: unknown, rel: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string') return { ok: false, error: 'invalid args' };
    return listDir(root, rel);
  });
  ipc.handle('fs:readFile', (_evt, root: unknown, rel: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string') return { ok: false, error: 'invalid args' };
    return readFileText(root, rel);
  });
  ipc.handle('fs:readBinary', (_evt, root: unknown, rel: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string') return { ok: false, error: 'invalid args' };
    return readFileBinary(root, rel);
  });
  ipc.handle('fs:writeFile', (_evt, root: unknown, rel: unknown, content: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string' || typeof content !== 'string') return { ok: false, error: 'invalid args' };
    return writeFileText(root, rel, content);
  });
  ipc.handle('fs:statAbs', (_evt, p: unknown) => {
    if (typeof p !== 'string' || p.length > 4096 || p.includes('\0')) return { exists: false, isFile: false, path: '' };
    return statAbs(p);
  });
  ipc.handle('fs:search', (_evt, root: unknown, query: unknown, opts: unknown) => {
    if (typeof root !== 'string' || typeof query !== 'string') return { ok: false, error: 'invalid args' };
    return searchInRoot(root, query, opts && typeof opts === 'object' ? (opts as SearchOptions) : {});
  });
  ipc.handle('fs:mkdir', (_evt, root: unknown, rel: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string') return { ok: false, error: 'invalid args' };
    return makeDirIn(root, rel);
  });
  ipc.handle('fs:createFile', (_evt, root: unknown, rel: unknown) => {
    if (typeof root !== 'string' || typeof rel !== 'string') return { ok: false, error: 'invalid args' };
    return createFileIn(root, rel);
  });
  ipc.handle('fs:rename', (_evt, root: unknown, from: unknown, to: unknown) => {
    if (typeof root !== 'string' || typeof from !== 'string' || typeof to !== 'string') return { ok: false, error: 'invalid args' };
    return renameIn(root, from, to);
  });

  ipc.handle('git:isRepo', (_evt, cwd: unknown) => (typeof cwd === 'string' ? isRepo(cwd) : false));
  ipc.handle('git:mainRepo', (_evt, cwd: unknown) => (typeof cwd === 'string' && cwd ? mainRepoRoot(cwd) : null));
  ipc.handle('git:branch', (_evt, cwd: unknown) => (typeof cwd === 'string' ? getBranch(cwd) : { error: 'invalid cwd' }));
  ipc.handle('git:status', (_evt, cwd: unknown) => (typeof cwd === 'string' ? getStatus(cwd) : { error: 'invalid cwd' }));
  ipc.handle('git:log', (_evt, cwd: unknown, n: unknown) => {
    if (typeof cwd !== 'string') return { error: 'invalid cwd' };
    return getLog(cwd, typeof n === 'number' ? Math.min(500, Math.max(1, n)) : 50);
  });
  ipc.handle('git:branches', (_evt, cwd: unknown) => (typeof cwd === 'string' ? getBranches(cwd) : { error: 'invalid cwd' }));
  ipc.handle('git:aheadBehind', (_evt, cwd: unknown) => (typeof cwd === 'string' ? getAheadBehind(cwd) : { error: 'invalid cwd' }));
  ipc.handle('git:diff', (_evt, cwd: unknown, relPath: unknown) => {
    if (typeof cwd !== 'string' || typeof relPath !== 'string') return { ok: false, error: 'invalid args' };
    return getDiff(cwd, relPath);
  });
  ipc.handle('git:logGraph', (_evt, cwd: unknown, n: unknown, skip: unknown) => {
    if (typeof cwd !== 'string') return { error: 'invalid args' };
    const count = Math.min(500, Math.max(1, typeof n === 'number' ? n : 200));
    return getLogGraph(cwd, count, Math.max(0, typeof skip === 'number' ? skip : 0));
  });
  ipc.handle('git:commitFiles', (_evt, cwd: unknown, sha: unknown) => {
    if (typeof cwd !== 'string' || typeof sha !== 'string') return { error: 'invalid args' };
    return getCommitFiles(cwd, sha);
  });
  ipc.handle('git:showFile', (_evt, cwd: unknown, rev: unknown, relPath: unknown) => {
    if (typeof cwd !== 'string' || typeof rev !== 'string' || typeof relPath !== 'string') return { ok: false, error: 'invalid args' };
    return getFileAtRev(cwd, rev, relPath);
  });
  ipc.handle('git:compareRefs', (_evt, cwd: unknown, base: unknown, head: unknown, mode: unknown) => {
    if (typeof cwd !== 'string' || typeof base !== 'string' || typeof head !== 'string') return { error: 'invalid args' };
    return compareRefs(cwd, base, head, mode === 'two' ? 'two' : 'three');
  });
  ipc.handle('git:worktrees', (_evt, cwd: unknown) => (typeof cwd === 'string' ? listWorktrees(cwd) : { error: 'invalid args' }));
  ipc.handle('git:checkout', (_evt, cwd: unknown, ref: unknown, detach: unknown) => {
    if (typeof cwd !== 'string' || typeof ref !== 'string') return { ok: false, error: 'invalid args' };
    // Never swap files under an agent that is working: a terminal in this tree
    // that wrote output in the last 10 seconds counts as mid run.
    const busy = deps.ptyManager.list().find((p) =>
      (p.cwd === cwd || p.cwd.startsWith(cwd.endsWith('/') ? cwd : `${cwd}/`)) && Date.now() - p.lastOutputAt < 10_000);
    if (busy) return { ok: false, error: `an agent is actively working in this repo (${busy.id}) — try again when it goes quiet` };
    return checkoutRef(cwd, ref, detach === true);
  });
}
