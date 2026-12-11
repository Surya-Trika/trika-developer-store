import 'server-only';
import { readFile, writeFile } from 'node:fs/promises';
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

/** Demo stores that ship with the repo. */
const DEMO_STORES_FILE = path.join(process.cwd(), 'data', 'stores.json');
/** Stores created in the Studio. Ignored by git, so pulling new code never clashes with them. */
const LOCAL_STORES_FILE = path.join(process.cwd(), 'data', 'stores.local.json');

async function readJsonArray(file: string): Promise<unknown[]> {
  try {
    const data = JSON.parse(await readFile(file, 'utf8')) as unknown;
    return Array.isArray(data) ? data : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`Could not read ${file}`, error);
    return [];
  }
}

/** Upgrades store configs saved by older versions (for example, before checkout was a required page). */
function migrate(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const store = { ...(raw as Record<string, unknown>) };
  const pages = Array.isArray(store['pages']) ? [...(store['pages'] as string[])] : [];
  if (!pages.includes('checkout')) pages.push('checkout');
  // Older stores used "content" without a list of content pages: keep showing the about page.
  if (pages.includes('content') && !Array.isArray(store['contentPages'])) store['contentPages'] = ['about'];
  store['pages'] = pages;
  return store;
}

/**
 * Store configs (the setup wizard's output): the demo stores plus the stores
 * created in the Studio. Read per request so new stores need no restart. A
 * broken entry is skipped and logged instead of taking every page down.
 */
export async function listStores(): Promise<StoreConfig[]> {
  const raw = [...(await readJsonArray(DEMO_STORES_FILE)), ...(await readJsonArray(LOCAL_STORES_FILE))];
  const stores: StoreConfig[] = [];
  for (const entry of raw) {
    const parsed = StoreConfigSchema.safeParse(migrate(entry));
    if (parsed.success) {
      if (!stores.some((s) => s.id === parsed.data.id)) stores.push(parsed.data);
    } else {
      const id = (entry as { id?: string })?.id ?? 'unknown';
      console.error(`Skipping store "${id}": ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    }
  }
  return stores;
}

/** Saves a store created in the Studio to the local (git-ignored) store list. */
export async function addLocalStore(store: StoreConfig): Promise<void> {
  const local = await readJsonArray(LOCAL_STORES_FILE);
  local.push(store);
  await writeFile(LOCAL_STORES_FILE, `${JSON.stringify(local, null, 2)}\n`);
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
