/**
 * Knowledge, history, telemetry, memory, GitHub, models, hero, integrity, missions, context triggers,
 * skills, worktrees, app info and dev flags — IPC shared by Electron main and the web server.
 * Moved verbatim from src/main/index.ts (step 4.4.10 and parts of 4.4.7/4.4.8/4.4.11/4.4.12).
 * Host-specific values are injected under their original names (see DataIpcDeps); the Electron-only
 * calls became deps.userDataDir / appVersion / appPath / revealItem.
 */
import type { IpcLike } from '../../core/ipcLike';
import { readFileSync } from 'node:fs';
import { join, resolve, sep, basename } from 'node:path';
import { homedir } from 'node:os';
import { readConfig, writeConfig, configIntegrityIssues, configDamagedPath, type ScheduledMission } from '../config';
import { type UsageLimitsReadOptions } from '../../shared/usageLimits';
import { installSkill, listLocalSkills, loadCatalog, uninstallSkill, type LocalSkill } from '../skills';
import { CONTEXT_MESSAGE_TOO_LONG, contextMessageOverCap, DEFAULT_CONTEXT_TRIGGER, type ContextTriggerConfig } from '../../shared/triggers';
import { listIssues, listCIRuns } from '../github';
import { listOwnedWorktrees, removeOwnedWorktree, worktreeSize, worktreeWork } from '../worktreeAdmin';
import { loadHero } from '../hero';
import { loadModelCatalog } from '../modelCatalog';


export interface DataIpcDeps {
  knowledge: import('../knowledge').KnowledgeManager;
  persist: import('../db').PersistStore;
  telemetry: import('../telemetry').TelemetryCollector;
  hive: import('../hive').HiveManager;
  usageProvider: Pick<import('../usage').UsageProvider, 'getAgentUsage'>;
  usageLimits: { read(opts: import('../../shared/usageLimits').UsageLimitsReadOptions): unknown };
  reflector: { reflectNow(id?: string): unknown };
  worktreeAdminContext: () => import('../worktreeAdmin').WorktreeAdminContext;
  MODEL_CATALOG_CACHE: () => string;
  storeMissions: (missions: import('../config').ScheduledMission[]) => void;
  syncContextTriggers: () => void;
  nextContextTrigger: (arg: unknown, current: import('../../shared/triggers').ContextTriggerConfig) => import('../../shared/triggers').ContextTriggerConfig;
  skillsResourceDir: () => string;
  DEV_NO_GOD: boolean;
  /** Electron: app.getPath('userData'); web: the server's data dir. */
  userDataDir: () => string;
  /** Electron: app.getVersion(). */
  appVersion: () => string;
  /** Electron: app.getAppPath() (where CHANGELOG.md is looked for first). */
  appPath: () => string;
  /** Electron: shell.showItemInFolder; web: the OS file manager on this computer. */
  revealItem: (absPath: string) => void | Promise<void>;
}

export function registerDataIpc(ipc: IpcLike, deps: DataIpcDeps): void {
  const { knowledge, persist, telemetry, hive, usageProvider, usageLimits, reflector, worktreeAdminContext, MODEL_CATALOG_CACHE, storeMissions, syncContextTriggers, nextContextTrigger, skillsResourceDir, DEV_NO_GOD } = deps;
  ipc.handle('kg:status', () => knowledge.status());

  ipc.handle('kg:list', () => knowledge.list());

  ipc.handle('kg:search', (_evt, query: unknown, limit: unknown) => {
    if (typeof query !== 'string' || !query.trim()) return [];
    return knowledge.search(query, typeof limit === 'number' ? limit : undefined);
  });

  ipc.handle('kg:get', (_evt, id: unknown) => (typeof id === 'string' && id ? knowledge.get(id) : null));

  ipc.handle('kg:remove', (_evt, id: unknown) => ({ ok: typeof id === 'string' && id ? knowledge.remove(id) : false }));

  ipc.handle('kg:ingestFiles', (_evt, payload: unknown) => {
    const p = (payload ?? {}) as { paths?: unknown; tags?: unknown };
    const paths = Array.isArray(p.paths) ? p.paths.filter((x): x is string => typeof x === 'string') : [];
    const tags = Array.isArray(p.tags) ? p.tags.filter((x): x is string => typeof x === 'string') : undefined;
    const results = paths.map((srcPath) => {
      try {
        const r = knowledge.ingestFile(srcPath, { tags });
        return { ok: true as const, srcPath, docId: r.docId, chunkCount: r.chunkCount };
      } catch (e) {
        return { ok: false as const, srcPath, error: e instanceof Error ? e.message : String(e) };
      }
    });
    return { results };
  });

  ipc.handle('history:add', (_evt, payload: unknown) => {
    const p = (payload ?? {}) as { agentId?: unknown; cwd?: unknown; text?: unknown };
    if (typeof p.agentId !== 'string' || typeof p.text !== 'string') return { ok: false, error: 'invalid args' };
    try {
      persist.addHistory({ agentId: p.agentId, cwd: typeof p.cwd === 'string' ? p.cwd : null, text: p.text });
      return { ok: true };
    } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
  });

  ipc.handle('history:list', (_evt, agentId: unknown, limit: unknown) =>
    persist.listHistory(typeof agentId === 'string' && agentId ? agentId : undefined, typeof limit === 'number' ? limit : undefined));

  ipc.handle('history:search', (_evt, query: unknown, limit: unknown) =>
    persist.searchHistory(typeof query === 'string' ? query : '', typeof limit === 'number' ? limit : undefined));

  ipc.handle('telemetry:usage', (_evt, agentId: unknown) => (typeof agentId === 'string' ? usageProvider.getAgentUsage(agentId) : null));

  ipc.handle('telemetry:spans', (_evt, agentId: unknown) => (typeof agentId === 'string' ? telemetry.getSpans(agentId) : []));

  ipc.handle('telemetry:snapshot', () => telemetry.snapshot());

  ipc.handle('telemetry:usageLimits', (_evt, opts: unknown) =>
    usageLimits.read(opts && typeof opts === 'object' ? (opts as UsageLimitsReadOptions) : {}));

  // hive:memoryStatus/searchMemory/memoryWakeUp/mineNow moved to registerHiveIpc.
  ipc.handle('memory:reflectNow', (_evt, id: unknown) => reflector.reflectNow(typeof id === 'string' && id ? id : undefined));

  ipc.handle('github:issues', (_evt, cwd: unknown) =>
    typeof cwd === 'string' ? listIssues(cwd) : { ok: false, error: 'no cwd' }
  );

  ipc.handle('github:ciRuns', (_evt, cwd: unknown) =>
    typeof cwd === 'string' ? listCIRuns(cwd) : { ok: false, error: 'no cwd' }
  );

  // v0.3.4: app self-knowledge for the voice get_app_info tool — version + the
  // newest CHANGELOG sections. Read-only; ships CHANGELOG.md with the app.
  ipc.handle('app:info', () => {
    let changelog = '';
    for (const p of [join(deps.appPath(), 'CHANGELOG.md'), join(process.cwd(), 'CHANGELOG.md')]) {
      try { changelog = readFileSync(p, 'utf8'); if (changelog) break; } catch { /* try next */ }
    }
    const top = changelog
      ? changelog.split(/\n## /).slice(1, 3).map((s) => `## ${s}`).join('\n').slice(0, 8000)
      : '';
    return { version: deps.appVersion(), changelog: top };
  });

  ipc.handle('dev:noGod', (): boolean => DEV_NO_GOD);

  ipc.handle('models:catalog', async (_evt, force: unknown) =>
    loadModelCatalog(MODEL_CATALOG_CACHE(), { force: force === true }));

  /** Plan copy and sponsor, fetched from the repo so they can change without a
   *  release. Validated in shared/heroPayload before it reaches the renderer. */
  ipc.handle('hero:payload', async (_evt, force: unknown) =>
    loadHero(join(deps.userDataDir(), 'hero.json'), { force: force === true }));

  // The settings file, agent list or board that exists but does not read: each is
  // kept as it is with a copy beside it, and writes to it pause (damagedFile.ts).
  // The window polls this for its banner.
  ipc.handle('integrity:issues', () => [...configIntegrityIssues(), ...hive.integrityIssues()]);

  // The banner's "show the file": selects the damaged file in the file
  // manager, its dated copy beside it. Only a file the list above names right
  // now, by that name; never a path from the window.
  ipc.handle('integrity:reveal', (_evt, name: unknown) => {
    if (typeof name !== 'string' || !name || basename(name) !== name) return { ok: false, error: 'not-listed' };
    const p = configDamagedPath(name) ?? hive.damagedPath(name);
    if (!p) return { ok: false, error: 'not-listed' };
    void deps.revealItem(p);
    return { ok: true };
  });

  ipc.handle('missions:list', () => readConfig().missions ?? []);

  ipc.handle('missions:save', (_evt, missions: unknown) => {
    storeMissions((Array.isArray(missions) ? missions : []) as ScheduledMission[]);
    return { ok: true };
  });

  ipc.handle('triggers:getContext', (): ContextTriggerConfig => readConfig().contextTrigger ?? DEFAULT_CONTEXT_TRIGGER);

  ipc.handle('triggers:setContext', (_evt, arg: unknown) => {
    const stored = readConfig().contextTrigger ?? DEFAULT_CONTEXT_TRIGGER;
    if (contextMessageOverCap(arg, stored)) throw new Error(CONTEXT_MESSAGE_TOO_LONG);
    const next = nextContextTrigger(arg, stored);
    writeConfig({ contextTrigger: next });
    // The timers ARE the setting — a cadence saved but not re-armed would keep
    // firing on the old rhythm until the next boot.
    syncContextTriggers();
    return next;
  });

  ipc.handle('skills:local', (_evt, cwd: unknown): LocalSkill[] => {
    const cfg = readConfig();
    const cwds = [...(typeof cwd === 'string' && cwd ? [cwd] : []), ...(cfg.registeredRepos ?? [])];
    try { return listLocalSkills({ cwds, bundledDir: skillsResourceDir() }); } catch (e) { console.error('[skills] local scan failed:', e); return []; }
  });

  ipc.handle('skills:catalog', (_evt, force: unknown) =>
    loadCatalog(join(deps.userDataDir(), 'skill-catalog.json'), { force: force === true }));

  ipc.handle('skills:install', (_evt, url: unknown, name: unknown) => {
    if (typeof url !== 'string' || typeof name !== 'string') return { ok: false as const, error: 'bad request' };
    return installSkill(url, name);
  });

  ipc.handle('skills:uninstall', (_evt, path: unknown) => {
    if (typeof path !== 'string') return { ok: false as const, error: 'bad request' };
    return uninstallSkill(path, { cwds: readConfig().registeredRepos ?? [] });
  });

  /** Reveal a skill on disk. `openExternal` is deliberately https-only, so a
   *  file:// URL cannot (and should not) be smuggled through it. */
  ipc.handle('skills:reveal', (_evt, path: unknown) => {
    if (typeof path !== 'string' || !path.trim()) return { ok: false, error: 'bad request' };
    const skillRoots = [join(homedir(), '.claude', 'skills'), join(homedir(), '.config', 'opencode')];
    const target = resolve(path);
    const inRoot = skillRoots.some((r) => target.startsWith(resolve(r) + sep))
      || (readConfig().registeredRepos ?? []).some((c) => target.startsWith(resolve(c) + sep));
    if (!inRoot) return { ok: false, error: 'outside a managed skills directory' };
    void deps.revealItem(target);
    return { ok: true };
  });

  ipc.handle('worktrees:list', () => listOwnedWorktrees(worktreeAdminContext()));

  ipc.handle('worktrees:work', (_evt, path: unknown) => (typeof path === 'string' && path ? worktreeWork(path, worktreeAdminContext()) : null));

  ipc.handle('worktrees:size', (_evt, path: unknown) => (typeof path === 'string' && path ? worktreeSize(path, worktreeAdminContext().roots) : null));

  ipc.handle('worktrees:remove', (_evt, path: unknown, confirmed: unknown) => {
    if (typeof path !== 'string' || !path) return { ok: false, code: 'git-failed', error: 'invalid path' };
    return removeOwnedWorktree(path, confirmed === true, worktreeAdminContext());
  });
}
