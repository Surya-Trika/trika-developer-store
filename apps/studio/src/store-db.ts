import type { StoreConfig } from '@trika/page-schema';
import { db, schemaOnce } from '@trika/backend-core';

/** The stores table (Neon Postgres) is owned by the studio service. Every call is a no-op without DATABASE_URL. */
const ensureSchema = schemaOnce([
  `CREATE TABLE IF NOT EXISTS stores (
     id TEXT PRIMARY KEY,
     owner_email TEXT,
     config JSONB NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
]);

export async function upsertDbStore(store: StoreConfig, ownerEmail?: string): Promise<void> {
  const pool = db();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query(
    `INSERT INTO stores (id, owner_email, config)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (id) DO UPDATE SET
       config = EXCLUDED.config,
       owner_email = COALESCE(EXCLUDED.owner_email, stores.owner_email)`,
    [store.id, ownerEmail ? ownerEmail.toLowerCase() : null, JSON.stringify(store)],
  );
}

export async function listDbStores(): Promise<StoreConfig[]> {
  const pool = db();
  if (!pool) return [];
  await ensureSchema(pool);
  const res = await pool.query<{ config: StoreConfig }>('SELECT config FROM stores ORDER BY created_at DESC');
  return res.rows.map((r) => r.config);
}

/** The store's owner as recorded in Postgres: undefined without DATABASE_URL or when the store is not in the table. */
export async function getDbStoreOwner(storeId: string): Promise<string | null | undefined> {
  const pool = db();
  if (!pool) return undefined;
  await ensureSchema(pool);
  const res = await pool.query<{ owner_email: string | null }>('SELECT owner_email FROM stores WHERE id = $1', [storeId]);
  return res.rows.length ? res.rows[0]!.owner_email : undefined;
}

export async function deleteDbStore(storeId: string): Promise<void> {
  const pool = db();
  if (!pool) return;
  await ensureSchema(pool);
  await pool.query('DELETE FROM stores WHERE id = $1', [storeId]);
}
