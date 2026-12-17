import { Redis } from 'ioredis';
import { env } from './env';

/**
 * Key-value store for sessions, carts and caches. Uses Redis when REDIS_URL is
 * set; otherwise an in-process map, so a single service still runs without
 * Docker (but nothing is shared between services or kept across restarts).
 */
export interface KeyValueStore {
  readonly backend: 'redis' | 'memory';
  getJson<T>(key: string): Promise<T | null>;
  setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  /** Deletes every key that starts with the prefix. */
  delPrefix(prefix: string): Promise<void>;
  /** Extends a key's lifetime without rewriting it. */
  touch(key: string, ttlSeconds: number): Promise<void>;
  close(): Promise<void>;
}

class RedisStore implements KeyValueStore {
  readonly backend = 'redis' as const;
  constructor(private readonly redis: Redis) {}

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const raw = JSON.stringify(value);
    if (ttlSeconds) await this.redis.set(key, raw, 'EX', ttlSeconds);
    else await this.redis.set(key, raw);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length) await this.redis.del(...keys);
  }

  async delPrefix(prefix: string): Promise<void> {
    let cursor = '0';
    do {
      const [next, keys] = await this.redis.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 200);
      cursor = next;
      if (keys.length) await this.redis.del(...keys);
    } while (cursor !== '0');
  }

  async touch(key: string, ttlSeconds: number): Promise<void> {
    await this.redis.expire(key, ttlSeconds);
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}

class MemoryStore implements KeyValueStore {
  readonly backend = 'memory' as const;
  private readonly map = new Map<string, { raw: string; expires: number }>();

  private live(key: string) {
    const entry = this.map.get(key);
    if (entry && entry.expires && entry.expires < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    return entry;
  }

  async getJson<T>(key: string): Promise<T | null> {
    const entry = this.live(key);
    return entry ? (JSON.parse(entry.raw) as T) : null;
  }

  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    this.map.set(key, { raw: JSON.stringify(value), expires: ttlSeconds ? Date.now() + ttlSeconds * 1000 : 0 });
  }

  async del(...keys: string[]): Promise<void> {
    for (const k of keys) this.map.delete(k);
  }

  async delPrefix(prefix: string): Promise<void> {
    for (const k of [...this.map.keys()]) if (k.startsWith(prefix)) this.map.delete(k);
  }

  async touch(key: string, ttlSeconds: number): Promise<void> {
    const entry = this.live(key);
    if (entry) entry.expires = Date.now() + ttlSeconds * 1000;
  }

  async close(): Promise<void> {
    this.map.clear();
  }
}

let shared: KeyValueStore | undefined;

export function kv(): KeyValueStore {
  if (shared) return shared;
  const url = env('REDIS_URL');
  if (url) {
    const redis = new Redis(url, { maxRetriesPerRequest: 2, lazyConnect: false });
    redis.on('error', (error) => console.error(`[redis] ${error.message}`));
    shared = new RedisStore(redis);
  } else {
    console.warn('[kv] REDIS_URL is not set: using an in-memory store (not shared between services)');
    shared = new MemoryStore();
  }
  return shared;
}

/** Returns the cached value, or loads, caches and returns it. Cache failures never fail the request. */
export async function cached<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
  const store = kv();
  const hit = await store.getJson<{ v: T }>(key).catch(() => null);
  if (hit) return hit.v;
  const value = await load();
  await store.setJson(key, { v: value }, ttlSeconds).catch(() => undefined);
  return value;
}
