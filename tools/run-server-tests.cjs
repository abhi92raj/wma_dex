const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

function killTree(pid) {
  if (!pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try { process.kill(pid, 'SIGTERM'); } catch { /* ignore */ }
  }
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'md-test-'));
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const tsxCli = path.resolve(__dirname, '..', 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.resolve(__dirname, '..', 'src', 'server', 'index.ts');

  const env = {
    ...process.env,
    MD_DATA_DIR: tmpDir,
    MD_API_PORT: String(port),
    MD_API_HOST: '127.0.0.1'
  };

  const server = spawn(process.execPath, [tsxCli, serverEntry], {
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let logs = '';
  server.stdout.on('data', (d) => { logs += d.toString(); });
  server.stderr.on('data', (d) => { logs += d.toString(); });

  let exitCode = 1;
  try {
    await waitForHealth(baseUrl, 30000);
    const tokenFile = path.join(tmpDir, '.api-token');
    const apiToken = fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8').trim() : '';

    const testFiles = fs.readdirSync(path.resolve(__dirname, '..', 'test'))
      .filter((f) => /^server-.*\.test\.mjs$/.test(f))
      // MD_TEST_FILTER=hive runs only the files whose name contains "hive".
      .filter((f) => !process.env.MD_TEST_FILTER || f.includes(process.env.MD_TEST_FILTER))
      .map((f) => path.join('test', f));

    const res = spawnSync(process.execPath, ['--test', ...testFiles], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, MD_API_URL: baseUrl, MD_DATA_DIR: tmpDir, MD_API_TOKEN: apiToken },
      stdio: 'inherit'
    });
    exitCode = res.status ?? 1;
    if (exitCode !== 0 || process.env.MD_SHOW_SERVER_LOG === '1') {
      // spawnSync blocked this event loop, so the server's output is still in the pipe.
      await new Promise((r) => setTimeout(r, 500));
      console.error('[run-server-tests] Server log:\n' + logs);
    }
  } catch (err) {
    console.error('[run-server-tests] Error:', err);
    console.error('[run-server-tests] Server logs:\n' + logs);
    exitCode = 1;
  } finally {
    killTree(server.pid);
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* best-effort */ }
  }

  process.exit(exitCode);
}

main();
