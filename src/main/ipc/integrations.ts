/**
 * Integrations IPC (records, keys sealed per address, key check, connection test, activity) —
 * shared by Electron main and the web server. Moved verbatim from src/main/index.ts (step 4.4.7).
 * Values never leave the host process: list is redacted, test returns only the upstream status.
 */
import { join } from 'node:path';
import type { IpcLike } from '../../core/ipcLike';
import * as integrations from '../integrations';
import { INTEGRATION_TEMPLATES } from '../../shared/integrations';
import { integrationHandlers } from '../integrationIpc';
import { keyCheckHandlers } from '../keyCheck';
import { draftForTest } from '../../core/integrationTest';
import { validateBaseUrl, resolveUpstreamUrl, buildAuthRequest } from '../../shared/integrations';
import { probePathFor, probeQueryFor } from '../../shared/integrations';
import { integrationActivity } from '../integrationActivity';
import { CUSTOM_SECRET_PREFIX, secretNameProblem } from '../../shared/customSecrets';

export interface IntegrationsIpcDeps {
  hive: import('../hive').HiveManager;
  brokerGrants: { onIntegrationsChanged(): void };
  BACKEND_KEY_ENV: Record<string, string>;
}

export function registerIntegrationsIpc(ipc: IpcLike, deps: IntegrationsIpcDeps): void {
  const { hive, brokerGrants, BACKEND_KEY_ENV } = deps;
  ipc.handle('integrations:list', (evt) => {
    return integrations.listRecordsRedacted();
  });
  ipc.handle('integrations:templates', () => INTEGRATION_TEMPLATES);
  const integrationIpc = integrationHandlers({
    upsertRecord: integrations.upsertRecord,
    setIntegrationSecret: integrations.setIntegrationSecret,
    removeRecord: integrations.removeRecord,
    onChanged: () => { brokerGrants.onIntegrationsChanged(); }
  });
  ipc.handle('integrations:upsert', (_evt, record: unknown) => integrationIpc.upsert(record));
  ipc.handle('integrations:setSecret', (_evt, payload: unknown) => integrationIpc.setSecret(payload));
  // The form's Save: a record, and then its key when the person typed one.
  ipc.handle('integrations:save', (_evt, payload: unknown) => {
    const p = (payload ?? {}) as { record?: unknown; secret?: unknown };
    const up = integrationIpc.upsert(p.record);
    if (!up.ok) return { ok: false, error: up.error };
    if (typeof p.secret === 'string' && p.secret.length > 0) {
      // The address this window showed: the key is sealed for it and no other.
      const shown = (p.record as { baseUrl?: unknown } | null)?.baseUrl;
      const ss = integrationIpc.setSecret({ id: up.record.id, secret: p.secret, baseUrl: typeof shown === 'string' ? shown : up.record.baseUrl });
      if (!ss.ok) return { ok: false, error: ss.error };
    }
    return { ok: true };
  });
  ipc.handle('integrations:remove', (_evt, payload: unknown) => integrationIpc.remove(payload));
  // The key check (preview 15): keys that wait for the person's yes, and Done. Values never leave main.
  const PROVIDER_NAMES: Record<string, string> = { anthropic: 'Anthropic', openai: 'OpenAI', google: 'Google', openrouter: 'OpenRouter', groq: 'Groq' };
  const keyCheck = keyCheckHandlers({
    held: integrations.heldSecrets,
    lastMove: integrations.lastSecretMove,
    lost: integrations.lostSecrets,
    seenLost: integrations.seenLostSecrets,
    oldRefs: integrations.oldSecretRefs,
    skipSeen: integrations.seenSecretSkip,
    seeSkip: integrations.seeSecretSkip,
    records: integrations.listRecords,
    release: integrations.releaseHeldSecret,
    forget: integrations.forgetHeldSecret,
    switchOff: integrations.disableRecord,
    providerName: (ref) => (ref.startsWith('apikey:') && Object.hasOwn(BACKEND_KEY_ENV, ref.slice('apikey:'.length)) ? PROVIDER_NAMES[ref.slice('apikey:'.length)] ?? ref.slice('apikey:'.length) : undefined),
    envName: (ref) => (ref.startsWith(CUSTOM_SECRET_PREFIX) && secretNameProblem(ref.slice(CUSTOM_SECRET_PREFIX.length)) === null ? ref.slice(CUSTOM_SECRET_PREFIX.length) : undefined),
    onChanged: () => brokerGrants.onIntegrationsChanged()
  });
  ipc.handle('integrations:keyCheck', () => keyCheck.list());
  ipc.handle('integrations:keyCheckAnswer', (_evt, payload: unknown) => keyCheck.answer(payload));
  // Probe an integration's reachability through the broker's own auth path (admin-only;
  // runs in main, so the secret is used but never returned — only the upstream status).
  ipc.handle('integrations:test', async (evt, payload: unknown) => {
    const p = (payload ?? {}) as { id?: unknown; path?: unknown };
    // Test before Connect, with the token typed on the form and nothing kept (core/integrationTest.ts).
    const typed = draftForTest(payload);
    if (typed && 'error' in typed) return { ok: false, error: typed.error };
    if (!typed && (typeof p.id !== 'string' || !p.id)) return { ok: false, error: 'id required' };
    const rec = typed ? typed.rec : integrations.getRecord(p.id as string);
    if (!rec) return { ok: false, error: 'unknown integration' };
    const probe = validateBaseUrl(rec.baseUrl);
    if (!probe.ok) return { ok: false, error: probe.error };
    // Confine the probe path through the SAME gate as the worker forward() path, so an
    // absolute URL / backslash-host / traversal in p.path can't override the origin and
    // exfiltrate the secret to an attacker host. Resolve (and reject) BEFORE the secret
    // is ever materialized, so a bad path never even decrypts it.
    // 0.5.5: with no path asked for, the record's (or its template's) read only
    // probe path, not the bare baseUrl that 404s whatever the key.
    const probePath = typeof p.path === 'string' && p.path ? p.path : probePathFor(INTEGRATION_TEMPLATES, rec);
    const target = resolveUpstreamUrl(rec.baseUrl, probePath);
    if (!target) return { ok: false, error: 'path escapes the integration baseUrl', code: 'bad_request' };
    let secret: string | undefined;
    if (typed) {
      secret = typed.secret;
    } else {
      secret = integrations.getSecret(rec.secretRef, { kind: 'http', url: rec.baseUrl });
    }
    // Both halves: a query-parameter API carries its credential in the URL, so a
    // probe that merged only the headers would report 401 on a working key.
    const { headers, query } = buildAuthRequest(rec, secret);
    for (const [k, v] of Object.entries(query)) target.searchParams.set(k, v);
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 15_000);
      // 0.5.6: monday.com takes its GraphQL query in a POST body, so a GET
      // cannot confirm a good token; its template names a read only query.
      const gql = typeof p.path === 'string' && p.path ? '' : probeQueryFor(INTEGRATION_TEMPLATES, rec);
      const r = gql
        ? await fetch(target, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ query: gql }), redirect: 'manual', signal: ac.signal })
        : await fetch(target, { method: 'GET', headers, redirect: 'manual', signal: ac.signal });
      clearTimeout(timer);
      if (!typed) logConnTest(rec.id, r.ok, r.status);
      return { ok: r.ok, status: r.status };
    } catch (e) {
      if (!typed) logConnTest(rec.id, false);
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  });
  /** One `conn-test` line for the connection's Activity tab (0.5.6): passed or
   *  not, and the status. Never the URL, its query or the error text. */
  function logConnTest(id: string, ok: boolean, status?: number): void {
    try { hive.appendLog({ kind: 'conn-test', id, ok, ...(status !== undefined ? { status } : {}) }); } catch { /* hive not bootstrapped yet */ }
  }
  // The Integrations screen's Activity tab (0.5.6): the last events of one
  // integration, newest first, from the tail of the hive log
  // (./integrationActivity.ts). A key of any other shape is an empty list.
  ipc.handle('integrations:activity', (evt, key: unknown) => {
    // In a window on an office: that office's own log.
    const root = hive.root();
    let reg: ReturnType<typeof hive.registry> = { godId: null, agents: {} };
    try { reg = hive.registry(); } catch { /* names fall back to ids */ }
    const nameOf = (id: string): string | undefined => reg.agents[id]?.name ?? (id === 'god' && reg.godId ? reg.agents[reg.godId]?.name : undefined);
    return integrationActivity(root ? join(root, 'log.jsonl') : null, key, { nameOf });
  });
}
