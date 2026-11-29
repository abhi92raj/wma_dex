/**
 * The settings save (`config:update`) — one body for the desktop app and the web server.
 *
 * Moved verbatim from `updateLocalConfig` in src/main/index.ts. What differs per host is injected:
 * the hive mirror, analytics, and what "start the office" means when the home folder goes from
 * unset to set (Electron: bootstrapHiveServices; web server: ensureOfficeStarted). That transition
 * is how ONBOARDING starts the office — the wizard saves `harnessHome` through this call.
 */
import { readConfig, writeConfig, type HarnessConfig } from './config';
import { CONTEXT_MESSAGE_TOO_LONG, contextMessageOverCap } from '../shared/triggers';

export interface ConfigUpdateDeps {
  hive: {
    enabled(): boolean;
    setOrchestratorMaySpawn(on: boolean): void;
    setTicketPrefix(prefix: string | undefined): void;
  };
  analytics: { setEnabled(on: boolean): void };
  /** Runs right after the write, before the hive mirrors (desktop: the onboarding funnel event,
   *  kept in src/main/index.ts — test/telemetry-funnel.test.cjs reads it there). */
  afterWrite?: (ctx: { wasOnboarded: boolean | undefined; next: HarnessConfig; patch: Partial<HarnessConfig> }) => void;
  /** The home folder was just set for the first time: start the hive-bound services. */
  bootstrapOffice: () => void;
}

export function applyConfigUpdate(patch: Partial<HarnessConfig>, deps: ConfigUpdateDeps): HarnessConfig {
  const { hive, analytics } = deps;
  // The cap on a context rule's message holds for this call too, not only for
  // the trigger form's own (`triggers:setContext`).
  if (patch && 'contextTrigger' in patch && contextMessageOverCap(patch.contextTrigger, readConfig().contextTrigger)) throw new Error(CONTEXT_MESSAGE_TOO_LONG);
  // FIRST RUN: every hive-bound service is started by bootstrapHiveServices(),
  // which runs once at app-ready and early-returns on `!hive.enabled()` — i.e.
  // whenever harnessHome is still null, which is exactly the state a fresh
  // install boots in. Onboarding then sets harnessHome through THIS handler and
  // nothing re-bootstrapped, so the hook server, message router, telemetry
  // collector and mission scheduler all stayed dead for the rest of the session.
  //
  // changeHome() has always handled this by relaunching; onboarding does not
  // relaunch, so bootstrap here on the null → set transition. Gated on the
  // transition so ordinary config writes never re-enter it.
  const hiveWasEnabled = hive.enabled();
  const wasOnboarded = readConfig().onboardingComplete;
  // 0.5.2: the responder is an agent id or nothing. '' from the Settings
  // select means "the orchestrator" and is stored as ABSENT, so a cleared
  // field and an older config.json with no field read the same.
  if ('responder' in patch) {
    patch.responder = typeof patch.responder === 'string' && patch.responder.trim() ? patch.responder.trim() : undefined;
  }
  // 0.5.3: the webhook default is stored the same way.
  if ('webhookResponder' in patch) {
    patch.webhookResponder = typeof patch.webhookResponder === 'string' && patch.webhookResponder.trim() ? patch.webhookResponder.trim() : undefined;
  }
  // 0.5.5: the season is one of two words or absent, and absent is Halloween.
  if ('seasonalTheme' in patch) {
    patch.seasonalTheme = patch.seasonalTheme === 'halloween' || patch.seasonalTheme === 'kraken' || patch.seasonalTheme === 'winter' || patch.seasonalTheme === 'spring' || patch.seasonalTheme === 'none' ? patch.seasonalTheme : undefined;
  }
  // The Roamer (2026-11-29): a plain boolean, and a budget clamped to the
  // roamer's own bounds so a hand-edited config cannot uncap the jester.
  if ('roamerEnabled' in patch) {
    patch.roamerEnabled = typeof patch.roamerEnabled === 'boolean' ? patch.roamerEnabled : undefined;
  }
  if ('roamerDailyTokenBudget' in patch) {
    const n = typeof patch.roamerDailyTokenBudget === 'number' && Number.isFinite(patch.roamerDailyTokenBudget) ? Math.floor(patch.roamerDailyTokenBudget) : NaN;
    patch.roamerDailyTokenBudget = Number.isFinite(n) ? Math.min(200000, Math.max(1000, n)) : undefined;
  }
  const next = writeConfig(patch);
  // Live opt-in/out from Settings → Privacy (TELEMETRY.md).
  if (typeof patch?.telemetryEnabled === 'boolean') analytics.setEnabled(patch.telemetryEnabled);
  // Activation funnel (v0.4.6): reported by the host on the false → true transition.
  deps.afterWrite?.({ wasOnboarded, next, patch });
  // Keep the hive's mirror of the spawn gate current (read per spawn for the PROMPT).
  if (typeof patch?.orchestratorMaySpawn === 'boolean') hive.setOrchestratorMaySpawn(patch.orchestratorMaySpawn);
  if (patch && 'ticketPrefix' in patch) hive.setTicketPrefix(patch.ticketPrefix);
  if (!hiveWasEnabled && hive.enabled()) {
    console.log('[hive] harnessHome configured — bootstrapping hive services');
    try { deps.bootstrapOffice(); } catch (e) { console.error('[hive] bootstrap after onboarding:', e); }
  }
  return next;
}
