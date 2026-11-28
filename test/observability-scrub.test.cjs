// Observability never stores a secret-looking value (src/server/observability.ts scrubDetails).
const test = require('node:test');
const assert = require('node:assert/strict');
const loadTs = require('./load-ts.cjs');
const { scrubDetails } = loadTs('src/server/observability.ts');

test('secret-looking keys are redacted, other values kept', () => {
  const out = scrubDetails({
    command: 'claude', apiKey: 'sk-1', token: 't', Authorization: 'Bearer x', password: 'p',
    env: { GITHUB_TOKEN: 'ghp', PATH: '/bin' }, count: 3
  });
  assert.equal(out.command, 'claude');
  assert.equal(out.count, 3);
  for (const k of ['apiKey', 'token', 'Authorization', 'password']) assert.equal(out[k], '[redacted]', k);
  assert.equal(out.env.GITHUB_TOKEN, '[redacted]');
  assert.equal(out.env.PATH, '/bin');
  assert.equal(JSON.stringify(out).includes('sk-1'), false);
});

test('undefined details stay undefined', () => {
  assert.equal(scrubDetails(undefined), undefined);
});
