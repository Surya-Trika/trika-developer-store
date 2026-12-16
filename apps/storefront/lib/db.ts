import 'server-only';
import { Pool } from 'pg';
import type { StoreConfig } from '@trika/page-schema';
import type { UserSession } from './auth';

export type SavedSelection = Record<string, string | string[]>;

const globalDb = globalThis as typeof globalThis & {
  __trikaPgPool?: Pool;
  __trikaSchemaReady?: Promise<void>;
};

export function isDbConfigured(): boolean {
  return Boolean(process.env['DATABASE_URL']);
}

function getPool(): Pool | null {
  const url = process.env['DATABASE_URL'];
  if (!url) return null;
  if (!globalDb.__trikaPgPool) {
    globalDb.__trikaPgPool = new Pool({
      connectionString: url,
      max: 5,
      ssl: url.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    });
  }
  return globalDb.__trikaPgPool;
}

async function ensureSchema(pool: Pool): Promise<void> {
  if (!globalDb.__trikaSchemaReady) {
    globalDb.__trikaSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          email TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          picture TEXT,
          provider TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          last_login_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_selections (
          user_email TEXT PRIMARY KEY REFERENCES users(email) ON DELETE CASCADE,
          selection JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS stores (
          id TEXT PRIMARY KEY,
          owner_email TEXT REFERENCES users(email) ON DELETE SET NULL,
          config JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_stores (
          store_id TEXT PRIMARY KEY,
          user_email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
    })();
  }
  await globalDb.__trikaSchemaReady;
}

export async function upsertUser(user: UserSession): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(
    `INSERT INTO users (email, name, picture, provider, last_login_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (email) DO UPDATE SET
       name = EXCLUDED.name,
       picture = COALESCE(EXCLUDED.picture, users.picture),
       provider = EXCLUDED.provider,
       last_login_at = now()`,
    [user.email.toLowerCase(), user.name, user.picture ?? null, user.provider],
  );
}

export async function listUsers(): Promise<UserSession[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema(pool);
  const res = await pool.query<{ email: string; name: string; picture: string | null; provider: string }>(
    'SELECT email, name, picture, provider FROM users ORDER BY last_login_at DESC LIMIT 10',
  );
  return res.rows.map((r) => ({
    email: r.email,
    name: r.name,
    picture: r.picture ?? undefined,
    provider: r.provider === 'google' ? 'google' : 'google-demo',
  }));
}

export async function getUserSelection(email: string): Promise<SavedSelection | null> {
  const pool = getPool();
  if (!pool) return null;
  await ensureSchema(pool);
  const res = await pool.query<{ selection: SavedSelection }>(
    'SELECT selection FROM user_selections WHERE user_email = $1',
    [email.toLowerCase()],
  );
  return res.rows[0]?.selection ?? null;
}

export async function saveUserSelection(email: string, selection: SavedSelection): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(
    `INSERT INTO user_selections (user_email, selection, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_email) DO UPDATE SET
       selection = EXCLUDED.selection,
       updated_at = now()`,
    [email.toLowerCase(), JSON.stringify(selection)],
  );
}

export async function upsertDbStore(store: StoreConfig, ownerEmail?: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);
  const email = ownerEmail ? ownerEmail.toLowerCase() : null;
  await pool.query(
    `INSERT INTO stores (id, owner_email, config)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (id) DO UPDATE SET
       config = EXCLUDED.config,
       owner_email = COALESCE(EXCLUDED.owner_email, stores.owner_email)`,
    [store.id, email, JSON.stringify(store)],
  );
  if (email) {
    await pool.query(
      `INSERT INTO user_stores (store_id, user_email)
       VALUES ($1, $2)
       ON CONFLICT (store_id) DO NOTHING`,
      [store.id, email],
    );
  }
}

export async function listDbStores(ownerEmail?: string): Promise<StoreConfig[]> {
  const pool = getPool();
  if (!pool) return [];
  await ensureSchema(pool);
  const res = ownerEmail
    ? await pool.query<{ config: StoreConfig }>(
        'SELECT config FROM stores WHERE owner_email = $1 ORDER BY created_at DESC',
        [ownerEmail.toLowerCase()],
      )
    : await pool.query<{ config: StoreConfig }>('SELECT config FROM stores ORDER BY created_at DESC');
  return res.rows.map((r) => r.config);
}

export async function countUserStores(email: string): Promise<number> {
  const pool = getPool();
  if (!pool) return 0;
  await ensureSchema(pool);
  const res = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM (
       SELECT id FROM stores WHERE owner_email = $1
       UNION
       SELECT store_id AS id FROM user_stores WHERE user_email = $1
     ) s`,
    [email.toLowerCase()],
  );
  return Number(res.rows[0]?.count ?? 0);
}

export async function recordUserStore(email: string, storeId: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(
    `INSERT INTO user_stores (store_id, user_email)
     VALUES ($1, $2)
     ON CONFLICT (store_id) DO NOTHING`,
    [storeId, email.toLowerCase()],
  );
}

export async function deleteUserStore(storeId: string): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query('DELETE FROM user_stores WHERE store_id = $1', [storeId]);
  await pool.query('DELETE FROM stores WHERE id = $1', [storeId]);
}
