/**
 * Shared IPC handlers for `workers:*`, `hire:*`, `roster:*`, and `floor:state`.
 * Registered by BOTH Electron main (`ipcMain`) and the web server (`IpcRegistry`).
 */
import type { IpcLike } from '../../core/ipcLike';
import type { HiveManager } from '../hive';
import type { RosterStore } from '../roster';
import { listWorkerHistory } from '../workerHistory';
import { isFloorState, type FloorState } from '../../shared/hivePicker';

export interface WorkersIpcDeps {
  hive: HiveManager;
  roster: RosterStore;
  listWorkers: () => { live: unknown[]; preserved: unknown[]; maxWorkers: number };
  stopWorker: (workerId: string) => { ok: boolean; error?: string };
  drainPendingHires?: () => unknown[];
  /** Record the new floor state. Return false when it is unchanged: nothing is logged (as before the move). */
  onFloorState?: (state: FloorState) => boolean;
  /** Runs after the log line (Electron: writeFleetSnapshot), same order as before the move. */
  afterFloorState?: (state: FloorState) => void;
}

export function registerWorkersIpc(ipc: IpcLike, deps: WorkersIpcDeps): void {
  const { hive, roster } = deps;

  ipc.handle('workers:list', () => deps.listWorkers());

  ipc.handle('workers:stop', (_evt, workerId: string) => {
    if (typeof workerId !== 'string' || !workerId) return { ok: false, error: 'invalid worker id' };
    return deps.stopWorker(workerId);
  });

  ipc.handle('workers:history', () => listWorkerHistory());

  ipc.handle('hire:drainPending', () => (deps.drainPendingHires ? deps.drainPendingHires() : []));

  ipc.handle('roster:write', (_evt, snap: unknown) => roster.write(snap));

  ipc.on('floor:state', (_evt, state: unknown) => {
    if (!isFloorState(state)) return;
    if (deps.onFloorState && deps.onFloorState(state) === false) return;
    if (hive.enabled()) {
      hive.appendLog(
        state === 'open'
          ? { kind: 'floor-open' }
          : {
              kind: 'floor-waiting',
              reason:
                'harness-config picker is showing; no agents will spawn until a config is opened ' +
                '(set openLastHiveOnLaunch in config.json to skip it on unattended hosts)'
            }
      );
    }
    deps.afterFloorState?.(state);
  });
}
