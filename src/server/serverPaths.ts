/**
 * WHERE THE OFFICE KEEPS ITS FILES — web server edition.
 *
 * Replaces src/main/electronPaths.ts for the standalone web server.
 * Registers OfficePaths and the secret cipher before any other module
 * is evaluated, exactly as electronPaths.ts does for Electron.
 *
 * userData → ~/.munder-difflin/ (or MD_DATA_DIR env)
 * bundled  → repo resources/ (or repo src/main/ for kg-core.cjs)
 */
import { setOfficePaths } from '../core/paths';
import { setSecretCipher } from '../core/secrets';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes } from 'node:crypto';
import sodium from 'libsodium-wrappers';

// Injected in the production server bundle; tsx development runs use package.json.
declare const __MD_APP_VERSION__: string | undefined;

// The repo root is two levels up from src/server/
const REPO_ROOT = resolve(__dirname, '..', '..');

/** Default user data directory. Overridable via MD_DATA_DIR env var. */
function defaultUserData(): string {
  const dir = process.env.MD_DATA_DIR || join(homedir(), '.munder-difflin');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

const userData = defaultUserData();

setOfficePaths({
  userData: () => userData,
  bundled: (name) =>
    name === 'kg-core.cjs'
      ? join(REPO_ROOT, 'src', 'main', name)
      : join(REPO_ROOT, 'resources', name)
});

// Secret cipher: use libsodium-wrappers (already a dependency) with a
// deterministic key derived from a file in userData. This replaces Electron's
// safeStorage which uses the OS keychain (DPAPI on Windows, Keychain on macOS).
//
// The key file is created on first run and must be kept secret. For a local-only
// app this provides equivalent security to safeStorage — the key is stored
// alongside the data it protects, which is the same trust model as DPAPI for a
// single-user machine.

const KEY_FILE = join(userData, '.secret-key');

let secretKey: Uint8Array | null = null;

async function ensureKey(): Promise<Uint8Array> {
  if (secretKey) return secretKey;
  await sodium.ready;
  const { readFileSync, writeFileSync } = await import('node:fs');
  if (existsSync(KEY_FILE)) {
    secretKey = new Uint8Array(Buffer.from(readFileSync(KEY_FILE, 'utf8'), 'hex'));
  } else {
    secretKey = sodium.crypto_secretbox_keygen();
    writeFileSync(KEY_FILE, Buffer.from(secretKey).toString('hex'), { mode: 0o600 });
  }
  return secretKey;
}

// Register the cipher synchronously with lazy key loading.
// The encrypt/decrypt are used infrequently (settings save/load) so the async
// overhead of ensureKey() is acceptable.
let keyReady: Promise<Uint8Array> | null = null;

setSecretCipher({
  available: () => true,
  encrypt: (plaintext: string): Buffer => {
    // Synchronous path: key MUST be loaded by the time encrypt is called.
    // The server init calls ensureKey() before anything uses secrets.
    if (!secretKey) throw new Error('Secret key not loaded yet — call ensureSecretsReady() first');
    const nonce = sodium.randombytes_buf(sodium.crypto_secretbox_NONCEBYTES);
    const cipher = sodium.crypto_secretbox_easy(
      new TextEncoder().encode(plaintext),
      nonce,
      secretKey
    );
    // Store as nonce + ciphertext
    return Buffer.concat([Buffer.from(nonce), Buffer.from(cipher)]);
  },
  decrypt: (ciphertext: Buffer): string => {
    if (!secretKey) throw new Error('Secret key not loaded yet — call ensureSecretsReady() first');
    const nonce = ciphertext.subarray(0, sodium.crypto_secretbox_NONCEBYTES);
    const cipher = ciphertext.subarray(sodium.crypto_secretbox_NONCEBYTES);
    const plainBytes = sodium.crypto_secretbox_open_easy(cipher, nonce, secretKey);
    return new TextDecoder().decode(plainBytes);
  }
});

/** Must be called once before any secret operations. */
export async function ensureSecretsReady(): Promise<void> {
  if (!keyReady) keyReady = ensureKey();
  await keyReady;
}

/** Load or create the local API session token (<userData>/.api-token). */
export function loadOrCreateApiToken(): string {
  const tokenFile = join(userData, '.api-token');
  if (process.env.MD_ROTATE_TOKEN !== '1' && existsSync(tokenFile)) {
    const existing = readFileSync(tokenFile, 'utf8').trim();
    if (/^[0-9a-f]{64}$/i.test(existing)) return existing;
  }
  const token = randomBytes(32).toString('hex');
  writeFileSync(tokenFile, token, { mode: 0o600 });
  return token;
}

/** The app version from the repo's package.json. One place, so a bundled build only changes this. */
export const APP_VERSION: string = (() => {
  if (typeof __MD_APP_VERSION__ === 'string' && __MD_APP_VERSION__) return __MD_APP_VERSION__;
  try {
    return String(JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).version ?? '0.0.0');
  } catch {
    return '0.0.0';
  }
})();

export { userData, REPO_ROOT };
