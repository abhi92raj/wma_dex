import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE = process.env.MD_API_URL || 'http://127.0.0.1:3001';
const TOKEN = process.env.MD_API_TOKEN || '';

describe('Munder Difflin Server Security (Step 1)', () => {
  it('rejects unauthenticated GET /api/config with 401', async () => {
    const res = await fetch(`${BASE}/api/config`);
    assert.equal(res.status, 401);
  });

  it('allows unauthenticated GET /api/health', async () => {
    const res = await fetch(`${BASE}/api/health`);
    assert.equal(res.status, 200);
  });

  it('rejects text/plain POST with valid token (CSRF protection) with 415', async () => {
    const res = await fetch(`${BASE}/api/config/folder-state`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'text/plain'
      },
      body: JSON.stringify({ path: process.cwd() })
    });
    assert.equal(res.status, 415);
  });

  it('rejects disallowed Origin with 403', async () => {
    const res = await fetch(`${BASE}/api/config`, {
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        Origin: 'https://evil.example'
      }
    });
    assert.equal(res.status, 403);
  });

  it('rejects WS upgrade without token and accepts WS upgrade with valid token', async () => {
    const wsUrl = BASE.replace(/^http/, 'ws') + '/ws';
    await new Promise((resolve, reject) => {
      const bad = new WebSocket(wsUrl);
      bad.on('error', () => resolve());
      bad.on('open', () => {
        bad.close();
        reject(new Error('WS should have rejected unauthenticated upgrade'));
      });
    });

    await new Promise((resolve, reject) => {
      const good = new WebSocket(`${wsUrl}?token=${encodeURIComponent(TOKEN)}`);
      good.on('error', reject);
      good.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.channel === 'connected') {
          good.close();
          resolve();
        }
      });
    });
  });
});
