/**
 * Open things on THIS computer from the web server (it always runs locally, decision D4).
 * Replacement for Electron's `shell.showItemInFolder` (links open in the browser itself: client.ts).
 *
 * Never pass these a string through a shell: arguments go straight to the program (spawn, no shell),
 * so a path or URL can't inject a command.
 */
import { spawn } from 'node:child_process';
import { dirname } from 'node:path';
import { statSync } from 'node:fs';

function run(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(file, args, { stdio: 'ignore', detached: true, windowsHide: false });
    p.once('error', reject);
    p.once('spawn', () => { p.unref(); resolve(); });
  });
}

/** Show `absPath` selected in the OS file manager (folders are opened at their parent, selected). */
export function revealInFileManager(absPath: string): Promise<void> {
  if (process.platform === 'win32') return run('explorer.exe', [`/select,${absPath}`]);
  if (process.platform === 'darwin') return run('open', ['-R', absPath]);
  let dir = absPath;
  try { if (!statSync(absPath).isDirectory()) dir = dirname(absPath); } catch { dir = dirname(absPath); }
  return run('xdg-open', [dir]);
}

