import { db, schemaOnce } from '@trika/backend-core';

export interface UserSession {
  name: string;
  email: string;
  picture?: string;
  provider: 'google' | 'google-demo';
}

export type SavedSelection = Record<string, string | string[]>;

/** Users, their saved wizard selections and the stores they made (Neon Postgres). No-ops without DATABASE_URL. */
const ensureSchema = schemaOnce([
  `CREATE TABLE IF NOT EXISTS users (
     email TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     picture TEXT,
     provider TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     last_login_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS user_selections (
     user_email TEXT PRIMARY KEY REFERENCES users(email) ON DELETE CASCADE,
     selection JSONB NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS user_stores (
     store_id TEXT PRIMARY KEY,
     user_email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
]);

export async function upsertUser(user: UserSession): Promise<void> {
  const pool = db();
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
  const pool = db();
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
  const pool = db();
  if (!pool) return null;
  await ensureSchema(pool);
  const res = await pool.query<{ selection: SavedSelection }>('SELECT selection FROM user_selections WHERE user_email = $1', [email.toLowerCase()]);
  return res.rows[0]?.selection ?? null;
}

export async function saveUserSelection(email: string, selection: SavedSelection): Promise<void> {
  const pool = db();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(
    `INSERT INTO user_selections (user_email, selection, updated_at)
     VALUES ($1, $2::jsonb, now())
     ON CONFLICT (user_email) DO UPDATE SET selection = EXCLUDED.selection, updated_at = now()`,
    [email.toLowerCase(), JSON.stringify(selection)],
  );
}

/** Stores the user made: kept in step from studio's store.created / store.deleted events. */
export async function countUserStores(email: string): Promise<number> {
  const pool = db();
  if (!pool) return 0;
  await ensureSchema(pool);
  const res = await pool.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM user_stores WHERE user_email = $1', [email.toLowerCase()]);
  return Number(res.rows[0]?.count ?? 0);
}

export async function recordUserStore(email: string, storeId: string): Promise<void> {
  const pool = db();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(
    `INSERT INTO user_stores (store_id, user_email) VALUES ($1, $2) ON CONFLICT (store_id) DO NOTHING`,
    [storeId, email.toLowerCase()],
  );
}

export async function deleteUserStore(storeId: string): Promise<void> {
  const pool = db();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query('DELETE FROM user_stores WHERE store_id = $1', [storeId]);
}
