const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function extractCthChannels() {
  const src = fs.readFileSync(path.join(ROOT, 'src', 'preload', 'cthApi.ts'), 'utf8');
  const channels = new Set();
  for (const m of src.matchAll(/\bt\.(?:invoke|send)\(\s*['"]([^'"]+)['"]/g)) {
    channels.add(m[1]);
  }
  return channels;
}

function extractHandledChannels() {
  const ipcDir = path.join(ROOT, 'src', 'main', 'ipc');
  const handled = new Set();
  if (!fs.existsSync(ipcDir)) return handled;
  for (const entry of fs.readdirSync(ipcDir)) {
    if (!entry.endsWith('.ts')) continue;
    const src = fs.readFileSync(path.join(ipcDir, entry), 'utf8');
    for (const m of src.matchAll(/\bipc\.(?:handle|on)\(\s*['"]([^'"]+)['"]/g)) {
      handled.add(m[1]);
    }
  }
  return handled;
}

// Step 5 Electron-only / browser-overridden channels
const ELECTRON_ONLY = new Set([
  'app:cancelClose',
  'app:confirmClose',
  'app:setLoginItem',
  'appMenu:popup',
  'dialog:attachFiles',
  'dialog:chooseFolder',
  'graphics:restart',
  'graphics:setMode',
  'graphics:status',
  'hire:openFile',
  'pty:sleepScreen',
  'realtime:action',
  'realtime:action:cancel',
  'realtime:action:confirm',
  'realtime:drainCompletions',
  'realtime:hasKey',
  'realtime:mintToken',
  'realtime:setSessionLive',
  'realtime:waitFor',
  'update:checkNow',
  'update:current',
  'update:openRelease',
  'update:simulate',
  'window:controls',
  'window:getVisibility',
  'window:newFloor'
]);

// Channels remaining to be moved into src/main/ipc/*.ts during Step 4.4.x
const NOT_YET_MOVED = new Set([
  'analytics:messageSent',
  'app:copyToClipboard',
  'app:info',
  'app:openExternal',
  'app:readClipboard',
  'app:resetAll',
  'app:setNotifications',
  'clipboard:saveImage',
  'codex:allowFolder',
  'codex:allowWaitingFolder',
  'codex:allowedFolders',
  'codex:heldFolders',
  'codex:waitingFolders',
  'codex:withdrawFolder',
  'config:changeHome',
  'config:deleteAvatar',
  'config:ensureHome',
  'config:get',
  'config:saveAvatar',
  'config:setAgentCodexMemory',
  'config:setAgentMcp',
  'config:setAgentSkillOff',
  'config:setAgentTokenCap',
  'config:skillsOffAtLaunch',
  'config:update',
  'customSecret:list',
  'customSecret:remove',
  'customSecret:set',
  'dev:noGod',
  'drop:saveFile',
  'floor:open',
  'floor:probe',
  'folder:state',
  'fs:createFile',
  'fs:listDir',
  'fs:mkdir',
  'fs:readBinary',
  'fs:readFile',
  'fs:rename',
  'fs:revealPath',
  'fs:search',
  'fs:statAbs',
  'fs:trash',
  'fs:writeFile',
  'git:aheadBehind',
  'git:branch',
  'git:branches',
  'git:checkout',
  'git:commitFiles',
  'git:compareRefs',
  'git:diff',
  'git:isRepo',
  'git:log',
  'git:logGraph',
  'git:mainRepo',
  'git:showFile',
  'git:status',
  'git:worktrees',
  'github:ciRuns',
  'github:issues',
  'hero:payload',
  'history:add',
  'history:list',
  'history:search',
  'hive:textSearch',
  'ide:dirty',
  'integrations:activity',
  'integrations:keyCheck',
  'integrations:keyCheckAnswer',
  'integrations:list',
  'integrations:remove',
  'integrations:save',
  'integrations:setSecret',
  'integrations:templates',
  'integrations:test',
  'integrations:upsert',
  'integrity:issues',
  'integrity:reveal',
  'kg:addFiles',
  'kg:get',
  'kg:ingestFiles',
  'kg:list',
  'kg:remove',
  'kg:search',
  'kg:status',
  'memory:reflectNow',
  'missions:list',
  'missions:save',
  'models:catalog',
  'providerKey:clear',
  'providerKey:has',
  'providerKey:set',
  'pty:cliMissingState',
  'pty:cliSetupLogin',
  'pty:cliSetupManual',
  'pty:cliSetupStart',
  'pty:cliSetupState',
  'pty:installCli',
  'pty:loginAct',
  'skills:catalog',
  'skills:install',
  'skills:local',
  'skills:reveal',
  'skills:uninstall',
  'slack:history',
  'slack:reply',
  'slack:replyScriptPath',
  'slack:setConfig',
  'slack:start',
  'slack:status',
  'slack:stop',
  'slack:test',
  'telegram:setWebhook',
  'telemetry:snapshot',
  'telemetry:spans',
  'telemetry:usage',
  'telemetry:usageLimits',
  'tools:status',
  'triggerHistory:clear',
  'triggerHistory:decide',
  'triggerHistory:list',
  'triggers:getContext',
  'triggers:setContext',
  'voice:terminal',
  'webhook:generateSecret',
  'webhook:setConfig',
  'webhook:start',
  'webhook:status',
  'webhook:stop',
  'webhooks:delete',
  'webhooks:generateSecret',
  'webhooks:list',
  'webhooks:retry',
  'webhooks:save',
  'webhooks:status',
  'worktrees:list',
  'worktrees:remove',
  'worktrees:size',
  'worktrees:work'
]);

test('IPC coverage guard: every cthApi channel is handled or explicitly listed', () => {
  const cthChannels = extractCthChannels();
  const handled = extractHandledChannels();

  const overlap = [...ELECTRON_ONLY].filter((c) => NOT_YET_MOVED.has(c));
  assert.deepEqual(overlap, [], 'Channels cannot be in both ELECTRON_ONLY and NOT_YET_MOVED');

  const missing = [...cthChannels].filter(
    (c) => !handled.has(c) && !ELECTRON_ONLY.has(c) && !NOT_YET_MOVED.has(c)
  );
  assert.deepEqual(missing, [], `Unhandled channels missing from NOT_YET_MOVED/ELECTRON_ONLY: ${missing.join(', ')}`);

  const alreadyHandledPending = [...NOT_YET_MOVED].filter((c) => handled.has(c));
  assert.deepEqual(
    alreadyHandledPending,
    [],
    `Channels already handled in src/main/ipc/*.ts must be removed from NOT_YET_MOVED: ${alreadyHandledPending.join(', ')}`
  );

  const alreadyHandledElectron = [...ELECTRON_ONLY].filter((c) => handled.has(c));
  assert.deepEqual(
    alreadyHandledElectron,
    [],
    `Channels already handled in src/main/ipc/*.ts must be removed from ELECTRON_ONLY: ${alreadyHandledElectron.join(', ')}`
  );

  const stalePending = [...NOT_YET_MOVED].filter((c) => !cthChannels.has(c));
  assert.deepEqual(stalePending, [], `Stale channels in NOT_YET_MOVED not in cthApi.ts: ${stalePending.join(', ')}`);

  const staleElectron = [...ELECTRON_ONLY].filter((c) => !cthChannels.has(c));
  assert.deepEqual(staleElectron, [], `Stale channels in ELECTRON_ONLY not in cthApi.ts: ${staleElectron.join(', ')}`);
});
