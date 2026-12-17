import type { Order } from '@trika/commerce-sdk';
import { db, schemaOnce } from '@trika/backend-core';

/**
 * Built-in OMS: orders placed through an adapter's placeOrder (the demo
 * catalog) are kept here, per store. Postgres when DATABASE_URL is set, so
 * orders survive restarts; otherwise memory. Platforms with their own OMS
 * (VTEX, Kibo) keep their orders there and never reach this store.
 *
 * Order numbers come from a per-store counter, so they keep counting up
 * across restarts and never repeat within a store.
 */
export interface OrderStore {
  /** Saves the order under the next number for its store and returns it with that number. */
  save(storeId: string, order: Order): Promise<Order>;
  get(storeId: string, orderId: string): Promise<Order | null>;
  /** Newest first. */
  list(storeId: string, limit?: number): Promise<Order[]>;
  deleteStore(storeId: string): Promise<void>;
}

const FIRST_NUMBER = 1001;
const LIST_LIMIT = 200;

/** "TDS-1003" -> "TDS-": the adapter's prefix, with the store's own number after it. */
const numbered = (order: Order, n: number): Order => ({ ...order, number: `${order.number.replace(/\d+$/, '') || 'ORD-'}${n}` });

const ensureSchema = schemaOnce([
  `CREATE TABLE IF NOT EXISTS orders (
     store_id   text        NOT NULL,
     id         text        NOT NULL,
     number     text        NOT NULL,
     created_at timestamptz NOT NULL,
     email      text        NOT NULL,
     status     text        NOT NULL,
     total      numeric     NOT NULL,
     currency   text        NOT NULL,
     data       jsonb       NOT NULL,
     PRIMARY KEY (store_id, id),
     UNIQUE (store_id, number)
   )`,
  `CREATE INDEX IF NOT EXISTS orders_store_created ON orders (store_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS order_counters (
     store_id    text    PRIMARY KEY,
     last_number integer NOT NULL
   )`,
]);

export function postgresOrders(pool: NonNullable<ReturnType<typeof db>>): OrderStore {
  return {
    async save(storeId, order) {
      await ensureSchema(pool);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        // Row lock on the counter: two checkouts at once still get different numbers.
        const { rows } = await client.query<{ last_number: number }>(
          `INSERT INTO order_counters (store_id, last_number) VALUES ($1, $2)
           ON CONFLICT (store_id) DO UPDATE SET last_number = order_counters.last_number + 1
           RETURNING last_number`,
          [storeId, FIRST_NUMBER],
        );
        const saved = numbered(order, rows[0]!.last_number);
        await client.query(
          `INSERT INTO orders (store_id, id, number, created_at, email, status, total, currency, data)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [storeId, saved.id, saved.number, saved.createdAt, saved.email, saved.status, saved.total.amount, saved.total.currency, saved],
        );
        await client.query('COMMIT');
        return saved;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async get(storeId, orderId) {
      await ensureSchema(pool);
      const { rows } = await pool.query<{ data: Order }>('SELECT data FROM orders WHERE store_id = $1 AND id = $2', [storeId, orderId]);
      return rows[0]?.data ?? null;
    },
    async list(storeId, limit = LIST_LIMIT) {
      await ensureSchema(pool);
      const { rows } = await pool.query<{ data: Order }>(
        'SELECT data FROM orders WHERE store_id = $1 ORDER BY created_at DESC LIMIT $2',
        [storeId, limit],
      );
      return rows.map((r) => r.data);
    },
    async deleteStore(storeId) {
      await ensureSchema(pool);
      await pool.query('DELETE FROM orders WHERE store_id = $1', [storeId]);
      await pool.query('DELETE FROM order_counters WHERE store_id = $1', [storeId]);
    },
  };
}

export function memoryOrders(): OrderStore {
  const byStore = new Map<string, Map<string, Order>>();
  const counters = new Map<string, number>();
  const ordersOf = (storeId: string) => {
    let m = byStore.get(storeId);
    if (!m) byStore.set(storeId, (m = new Map()));
    return m;
  };
  return {
    async save(storeId, order) {
      const n = (counters.get(storeId) ?? FIRST_NUMBER - 1) + 1;
      counters.set(storeId, n);
      const saved = numbered(order, n);
      ordersOf(storeId).set(saved.id, saved);
      return saved;
    },
    async get(storeId, orderId) {
      return byStore.get(storeId)?.get(orderId) ?? null;
    },
    async list(storeId, limit = LIST_LIMIT) {
      return [...(byStore.get(storeId)?.values() ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    },
    async deleteStore(storeId) {
      byStore.delete(storeId);
      counters.delete(storeId);
    },
  };
}

let store: OrderStore | undefined;

export function orders(): OrderStore {
  if (store) return store;
  const pool = db();
  return (store = pool ? postgresOrders(pool) : memoryOrders());
}

export const ordersBackend = (): 'postgres' | 'memory' => (db() ? 'postgres' : 'memory');
