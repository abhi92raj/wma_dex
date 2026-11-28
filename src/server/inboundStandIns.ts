/**
 * Web-server stand-ins for Slack, webhooks, Telegram, trigger history and full reset.
 *
 * In the desktop app these channels drive inbound network servers (Slack socket/poller/event
 * server, the public webhook server and its tunnels, the held-call approval queue). That code is
 * ~1,000 lines of src/main/index.ts with shared mutable state and is NOT shared with the server yet
 * (see docs/build/progress.md). Until it is, the browser gets honest answers in the shapes the
 * screens expect instead of "Unknown method":
 *  - reads come from the same files the desktop app reads (webhook list, trigger and Slack history);
 *  - status says "not running" and why;
 *  - anything that would start, save or send answers ok:false with the reason.
 * These are registered on the server only, so the IPC coverage test still lists the channels as
 * not moved — which is the truth.
 */
import type { IpcRegistry } from './ipcRegistry';
import { readConfig } from '../main/config';
import { listSlackHistory } from '../main/slackHistory';
import { listTriggerHistory, clearTriggerHistory } from '../main/triggerHistory';
import { SLACK_MODES, type SlackMode, type SlackStatus } from '../shared/slackMode';

export const INBOUND_DESKTOP_ONLY = 'Slack, webhooks and Telegram run in the desktop app for now; the browser version shows them read-only.';

const refuse = () => ({ ok: false as const, error: INBOUND_DESKTOP_ONLY });

export function registerInboundStandIns(ipc: IpcRegistry, opts: { onTriggerHistoryChanged?: () => void } = {}): void {
  // ── Slack ──
  ipc.handle('slack:status', (): SlackStatus => {
    const saved = (readConfig() as { slackMode?: unknown }).slackMode;
    const mode: SlackMode = SLACK_MODES.includes(saved as SlackMode) ? (saved as SlackMode) : 'polling';
    return { running: false, mode, lastError: INBOUND_DESKTOP_ONLY };
  });
  ipc.handle('slack:history', () => listSlackHistory());
  ipc.handle('slack:start', () => refuse());
  ipc.handle('slack:stop', () => ({ ok: true })); // nothing runs here
  ipc.handle('slack:test', () => refuse());
  ipc.handle('slack:reply', () => refuse());
  ipc.handle('slack:replyScriptPath', () => '');
  ipc.handle('slack:setConfig', () => refuse());

  // ── Webhooks (one server for every endpoint) + the legacy single webhook ──
  ipc.handle('webhooks:list', () => readConfig().webhookTriggers ?? []);
  ipc.handle('webhooks:status', () => ({ running: false, starting: false, error: INBOUND_DESKTOP_ONLY, endpoints: [] }));
  ipc.handle('webhooks:save', () => refuse());
  ipc.handle('webhooks:delete', () => refuse());
  ipc.handle('webhooks:generateSecret', () => refuse());
  ipc.handle('webhooks:retry', () => refuse());
  ipc.handle('webhook:status', () => ({ running: false }));
  ipc.handle('webhook:start', () => refuse());
  ipc.handle('webhook:stop', () => ({ ok: true }));
  ipc.handle('webhook:generateSecret', () => refuse());
  ipc.handle('webhook:setConfig', () => refuse());
  ipc.handle('telegram:setWebhook', () => refuse());

  // ── Trigger history (read and clear are local files; decide dispatches work → desktop) ──
  ipc.handle('triggerHistory:list', () => listTriggerHistory());
  ipc.handle('triggerHistory:clear', (_evt, arg: unknown) => {
    const source = arg === 'webhook' || arg === 'org' ? arg : undefined;
    clearTriggerHistory(source);
    opts.onTriggerHistoryChanged?.();
    return { ok: true };
  });
  ipc.handle('triggerHistory:decide', () => null); // the desktop app's "nothing decided" answer

  // ── Full reset wipes the desktop app's data and relaunches it: never from a browser tab ──
  ipc.handle('app:resetAll', () => ({ ok: false, error: 'Reset is available in the desktop app only.' }));
}
