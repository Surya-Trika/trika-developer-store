import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { AdapterRegistry, type CommerceAdapter } from '@trika/commerce-sdk';
import { createMockAdapter, mockAdapterInfo } from '@trika/adapter-mock';
import { createKiboAdapter, kiboAdapterInfo } from '@trika/adapter-kibo';
import { createVtexAdapter, vtexAdapterInfo } from '@trika/adapter-vtex';
import { StoreConfigSchema, type StoreConfig } from '@trika/page-schema';
import { loadStoreSecrets } from './secrets';

/** Every supported platform. Adding a platform = one more register() call. */
export const adapters = new AdapterRegistry()
  .register(mockAdapterInfo, () => createMockAdapter())
  .register(vtexAdapterInfo, createVtexAdapter)
  .register(kiboAdapterInfo, createKiboAdapter);

const STORES_FILE = path.join(process.cwd(), 'data', 'stores.json');

/** Store configs (the setup wizard's output). Read per request so new stores need no restart. */
export async function listStores(): Promise<StoreConfig[]> {
  const raw = JSON.parse(await readFile(STORES_FILE, 'utf8')) as unknown[];
  return raw.map((s) => StoreConfigSchema.parse(s));
}

export async function getStore(id: string): Promise<StoreConfig | undefined> {
  return (await listStores()).find((s) => s.id === id);
}

/**
 * Picks the store for a request: explicit id first, then hostname, then DEFAULT_STORE_ID.
 * Returns null when nothing matches, so the visitor lands on the Studio.
 */
export async function resolveStore(storeId: string | null, host: string | null): Promise<StoreConfig | null> {
  const stores = await listStores();
  const hostname = host?.split(':')[0] ?? '';
  const store =
    (storeId && stores.find((s) => s.id === storeId)) ||
    stores.find((s) => s.domains.includes(hostname)) ||
    stores.find((s) => s.id === process.env['DEFAULT_STORE_ID']);
  return store || null;
}

/**
 * Builds the store's adapter. Settings come from the env variables named in the
 * config, overridden by the store's own encrypted settings saved by the Studio.
 */
export async function adapterFor(store: StoreConfig): Promise<CommerceAdapter> {
  const fromEnv = Object.fromEntries(
    Object.entries(store.stack.env).map(([key, envName]) => [key, process.env[envName]]),
  );
  const own = store.stack.hasCredentials ? await loadStoreSecrets(store.id) : {};
  return adapters.create(store.stack.adapter, { ...fromEnv, ...own });
}
