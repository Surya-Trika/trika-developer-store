import pg from 'pg';
import { env } from './env';

/**
 * Postgres (Neon) pool. Optional: services that keep data in Postgres skip it
 * when DATABASE_URL is not set. Each service creates only its own tables.
 */
let pool: pg.Pool | null | undefined;

export function isDbConfigured(): boolean {
  return Boolean(env('DATABASE_URL'));
}

export function db(): pg.Pool | null {
  if (pool !== undefined) return pool;
  const url = env('DATABASE_URL');
  pool = url
    ? new pg.Pool({ connectionString: url, max: 5, ssl: url.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined })
    : null;
  return pool;
}

/** Runs the schema statements once per process before the first query. */
export function schemaOnce(statements: string[]): (pool: pg.Pool) => Promise<void> {
  let ready: Promise<void> | undefined;
  return (p) => {
    ready ??= (async () => {
      for (const sql of statements) await p.query(sql);
    })().catch((error) => {
      ready = undefined;
      throw error;
    });
    return ready;
  };
}
