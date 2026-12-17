import type { StoreConfig } from '@trika/page-schema';
import { serviceClient } from './client';
import { HttpError } from './errors';
import { cached, kv } from './kv';

/**
 * Store configs are owned by the studio service. Other services look them up
 * here: one Redis-cached GET per store. Studio clears the key whenever it
 * changes a store (storeCacheKey), so the cache never outlives an edit.
 */
export const storeCacheKey = (storeId: string) => `studio:store:${storeId}`;
const TTL_SECONDS = 300;

const studio = () => serviceClient('studio');

export async function getStoreConfig(storeId: string): Promise<StoreConfig | null> {
  return cached(storeCacheKey(storeId), TTL_SECONDS, async () => {
    try {
      return await studio().get<StoreConfig>(`/stores/${encodeURIComponent(storeId)}`);
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return null;
      throw error;
    }
  });
}

export async function requireStoreConfig(storeId: string): Promise<StoreConfig> {
  const store = await getStoreConfig(storeId);
  if (!store) throw new HttpError(404, `Store "${storeId}" not found`);
  return store;
}

export async function forgetStoreConfig(storeId: string): Promise<void> {
  await kv().del(storeCacheKey(storeId)).catch(() => undefined);
}

/** Platform and settings to build a store's commerce adapter (env values merged with the store's own). */
export interface AdapterSettingsReply {
  adapter: string;
  settings: Record<string, string | undefined>;
}

/** Internal only: the reply carries secrets, so it is never cached in Redis. */
export function getAdapterSettings(storeId: string): Promise<AdapterSettingsReply> {
  return studio().get<AdapterSettingsReply>(`/internal/stores/${encodeURIComponent(storeId)}/adapter-settings`);
}
