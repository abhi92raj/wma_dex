import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';

const BASE = process.env.MD_API_URL || 'http://127.0.0.1:3001';
const TOKEN = process.env.MD_API_TOKEN || '';

describe('Munder Difflin PTY Streaming & Scrollback (Step 2)', () => {
  it('streams pty:data:<id> over WebSocket and retains output in scrollback', async () => {
    const id = `pty-stream-${Date.now()}`;
    const wsUrl = `${BASE.replace(/^http/, 'ws')}/ws?token=${encodeURIComponent(TOKEN)}`;

    let collected = '';
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.once('error', reject);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.channel === 'connected') resolve();
      });
    });

    const dataReceived = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for pty:data:${id}. Got: ${collected}`)), 5000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.channel === `pty:data:${id}`) {
          const chunk = Array.isArray(msg.payload) ? msg.payload[0] : msg.payload;
          if (typeof chunk !== 'string') return;
          collected += chunk;
          if (collected.includes('hello-md')) {
            clearTimeout(timer);
            resolve();
          }
        }
      });
    });

    const spawnRes = await fetch(`${BASE}/api/pty/spawn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TOKEN}`
      },
      body: JSON.stringify({
        id,
        cwd: process.cwd(),
        command: process.platform === 'win32' ? 'cmd.exe' : 'sh',
        args: process.platform === 'win32' ? ['/c', 'echo', 'hello-md'] : ['-c', 'echo hello-md'],
        cols: 80,
        rows: 24
      })
    });
    const spawnBody = await spawnRes.json();
    assert.equal(spawnRes.status, 200);
    assert.equal(spawnBody.ok, true);

    await dataReceived;
    ws.close();

    const sbRes = await fetch(`${BASE}/api/pty/${encodeURIComponent(id)}/scrollback`, {
      headers: { Authorization: `Bearer ${TOKEN}` }
    });
    assert.equal(sbRes.status, 200);
    const sb = await sbRes.json();
    assert.ok(sb.data.includes('hello-md'), `Expected scrollback to include hello-md, got: ${sb.data}`);
    assert.ok(sb.offset > 0);
  });
});
