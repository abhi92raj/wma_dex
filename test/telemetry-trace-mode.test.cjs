'use strict';

// Trace mode (2026-11-29, Muse): CLI tool spans must reach a subscriber as
// they are ingested, so the server can persist them into the observability
// store and a session can be reviewed live and after a restart while agents
// work in the background. The span ring alone is in-memory only.
//
// Asserted here:
//   1. an OTLP tool_result log produces an onToolSpan callback carrying the
//      tool name, success flag, duration and session id;
//   2. unsubscribing stops the feed;
//   3. the WIRING: config carries traceMode defaulting to true, and the web
//      server records spans into observability gated on that flag (asserted
//      against source text, the pattern this suite uses for wiring that
//      cannot load under plain node).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const { TelemetryCollector } = loadTs('src/main/telemetry.ts');

function toolResultBatch(agentId, sessionId, tool, success, durationMs) {
  const attr = (key, value) => ({ key, value });
  return {
    resourceLogs: [{
      resource: { attributes: [attr('agent.id', { stringValue: agentId })] },
      scopeLogs: [{
        logRecords: [{
          body: { stringValue: 'tool_result' },
          attributes: [
            attr('event.name', { stringValue: 'tool_result' }),
            attr('session.id', { stringValue: sessionId }),
            attr('tool_name', { stringValue: tool }),
            attr('success', { boolValue: success }),
            attr('duration_ms', { intValue: String(durationMs) })
          ]
        }]
      }]
    }]
  };
}

async function postLogs(endpoint, body) {
  const response = await fetch(`${endpoint}/v1/logs`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  assert.equal(response.status, 200);
  await response.text();
}

test('trace mode: onToolSpan fires for an ingested CLI tool_result', async (t) => {
  const telemetry = new TelemetryCollector({ host: '127.0.0.1', port: 0 });
  await telemetry.start();
  t.after(() => telemetry.stop());
  const endpoint = telemetry.endpoint();

  const seen = [];
  const off = telemetry.onToolSpan((span) => seen.push(span));
  await postLogs(endpoint, toolResultBatch('agent-9', 'sess-1', 'Bash', true, 1234));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].agentId, 'agent-9');
  assert.equal(seen[0].sessionId, 'sess-1');
  assert.equal(seen[0].tool, 'Bash');
  assert.equal(seen[0].success, true);
  assert.equal(seen[0].durationMs, 1234);

  off();
  await postLogs(endpoint, toolResultBatch('agent-9', 'sess-1', 'Read', false, 10));
  assert.equal(seen.length, 1, 'unsubscribed listener receives nothing more');
});

test('trace mode: wiring — config default on, server persists spans gated on the flag', () => {
  const root = path.resolve(__dirname, '..');
  const config = fs.readFileSync(path.join(root, 'src/main/config.ts'), 'utf8');
  assert.match(config, /traceMode\?: boolean/);
  assert.match(config, /traceMode: true/);
  const server = fs.readFileSync(path.join(root, 'src/server/index.ts'), 'utf8');
  assert.match(server, /telemetry\.onToolSpan\(/);
  assert.match(server, /readConfig\(\)\.traceMode === false/);
  assert.match(server, /kind: 'tool'/);
});
