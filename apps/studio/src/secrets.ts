import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from '@trika/backend-core';

/**
 * Per-store connection settings (VTEX account, Kibo client secret, ...) entered
 * in the Studio. Stored encrypted with AES-256-GCM under data/secrets/, which
 * git ignores. The key comes from STORE_SECRETS_KEY (64 hex characters); in
 * development a key is generated once into data/.secrets-key.
 */
const DATA = DATA_DIR;
const SECRETS_DIR = path.join(DATA, 'secrets');
const DEV_KEY_FILE = path.join(DATA, '.secrets-key');

async function key(): Promise<Buffer> {
  const fromEnv = process.env['STORE_SECRETS_KEY'];
  if (fromEnv) {
    const buf = Buffer.from(fromEnv, 'hex');
    if (buf.length !== 32) throw new Error('STORE_SECRETS_KEY must be 64 hex characters (32 bytes)');
    return buf;
  }
  if (process.env['NODE_ENV'] === 'production' && process.env['ALLOW_DEV_SECRETS_KEY'] !== 'true') {
    throw new Error('Set STORE_SECRETS_KEY (64 hex characters) in production: it encrypts store connection settings and shopper sessions');
  }
  try {
    return Buffer.from((await readFile(DEV_KEY_FILE, 'utf8')).trim(), 'hex');
  } catch {
    const fresh = randomBytes(32);
    await mkdir(DATA, { recursive: true });
    await writeFile(DEV_KEY_FILE, fresh.toString('hex'), { mode: 0o600 });
    return fresh;
  }
}

/** A separate 32-byte key for another purpose (e.g. session cookies), derived from the secrets key. */
export async function derivedKey(purpose: string): Promise<Buffer> {
  return Buffer.from(hkdfSync('sha256', await key(), Buffer.alloc(0), `trika:${purpose}`, 32));
}

const fileFor = (storeId: string) => path.join(SECRETS_DIR, `${storeId.replace(/[^a-z0-9-]/g, '')}.json`);

export async function saveStoreSecrets(storeId: string, values: Record<string, string>): Promise<void> {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', await key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(values), 'utf8'), cipher.final()]);
  await mkdir(SECRETS_DIR, { recursive: true });
  await writeFile(
    fileFor(storeId),
    JSON.stringify({ iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') }),
    { mode: 0o600 },
  );
}

export async function loadStoreSecrets(storeId: string): Promise<Record<string, string>> {
  let raw: { iv: string; tag: string; data: string };
  try {
    raw = JSON.parse(await readFile(fileFor(storeId), 'utf8'));
  } catch {
    return {};
  }
  const decipher = createDecipheriv('aes-256-gcm', await key(), Buffer.from(raw.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(raw.tag, 'base64'));
  const text = Buffer.concat([decipher.update(Buffer.from(raw.data, 'base64')), decipher.final()]).toString('utf8');
  return JSON.parse(text) as Record<string, string>;
}
