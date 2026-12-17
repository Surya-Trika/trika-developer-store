import 'server-only';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AdapterRegistry, type CommerceAdapter } from '@trika/commerce-sdk';
import { createMockAdapter, mockAdapterInfo } from '@trika/adapter-mock';
import { createKiboAdapter, kiboAdapterInfo } from '@trika/adapter-kibo';
import { createVtexAdapter, vtexAdapterInfo } from '@trika/adapter-vtex';
import { StoreConfigSchema, type StoreConfig } from '@trika/page-schema';
import { deleteUserStore, listDbStores, upsertDbStore } from './db';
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
  const dbStores = await listDbStores().catch(() => []);
  const raw = [...(await readJsonArray(DEMO_STORES_FILE)), ...(await readJsonArray(LOCAL_STORES_FILE)), ...dbStores];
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

/** Saves a store created in the Studio to Neon Postgres and the local (git-ignored) store list. */
export async function addLocalStore(store: StoreConfig, ownerEmail?: string): Promise<void> {
  await upsertDbStore(store, ownerEmail).catch((err) => console.error('upsertDbStore failed:', err));
  const local = await readJsonArray(LOCAL_STORES_FILE);
  local.push(store);
  await writeFile(LOCAL_STORES_FILE, `${JSON.stringify(local, null, 2)}\n`);
}

const DEMO_IDS = new Set(['atelier-demo', 'street-demo', 'vtex-demo', 'kibo-demo']);

export function isBuiltInDemoStore(id: string): boolean {
  return DEMO_IDS.has(id);
}

/** Deletes a user-created store, its generated site versions, and its encrypted secrets. */
export async function deleteStore(storeId: string): Promise<boolean> {
  if (DEMO_IDS.has(storeId)) return false;

  let removed = false;
  for (const file of [LOCAL_STORES_FILE, DEMO_STORES_FILE]) {
    const entries = await readJsonArray(file);
    const next = entries.filter((e) => (e as { id?: string })?.id !== storeId);
    if (next.length !== entries.length) {
      await writeFile(file, `${JSON.stringify(next, null, 2)}\n`);
      removed = true;
    }
  }

  await deleteUserStore(storeId).catch((err) => console.error('deleteUserStore failed:', err));
  const safeId = storeId.replace(/[^a-z0-9-]/g, '');
  if (safeId) {
    await rm(path.join(process.cwd(), 'data', 'sites', safeId), { recursive: true, force: true });
    await rm(path.join(process.cwd(), 'data', 'secrets', `${safeId}.json`), { force: true });
  }
  return removed;
}

export async function renameStore(storeId: string, newName: string): Promise<boolean> {
  const name = newName.trim().slice(0, 40);
  if (name.length < 2 || DEMO_IDS.has(storeId)) return false;
  const store = await getStore(storeId);
  if (!store) return false;

  const updated: StoreConfig = { ...store, name };
  await upsertDbStore(updated).catch((err) => console.error('upsertDbStore failed:', err));
  for (const file of [LOCAL_STORES_FILE, DEMO_STORES_FILE]) {
    const entries = await readJsonArray(file);
    const idx = entries.findIndex((e) => (e as { id?: string })?.id === storeId);
    if (idx >= 0) {
      entries[idx] = { ...(entries[idx] as object), name };
      await writeFile(file, `${JSON.stringify(entries, null, 2)}\n`);
    }
  }
  const siteDir = path.join(process.cwd(), 'data', 'sites', storeId.replace(/[^a-z0-9-]/g, ''));
  try {
    const { readdir } = await import('node:fs/promises');
    const files = await readdir(siteDir);
    for (const f of files.filter((x) => x === 'draft.json' || /^v\d+\.json$/.test(x))) {
      const p = path.join(siteDir, f);
      const doc = JSON.parse(await readFile(p, 'utf8')) as {
        chrome?: { header?: { component: string; props: Record<string, unknown> }[]; footer?: { component: string; props: Record<string, unknown> }[] };
      };
      const hdr = doc.chrome?.header?.find((s) => s.component === 'site-header');
      if (hdr && typeof hdr.props['logo'] === 'string' && hdr.props['logo'].toUpperCase() === store.name.toUpperCase().slice(0, 24)) {
        hdr.props['logo'] = name.toUpperCase().slice(0, 24);
      }
      const ftr = doc.chrome?.footer?.find((s) => s.component === 'site-footer');
      if (ftr && typeof ftr.props['note'] === 'string' && ftr.props['note'].startsWith('©')) {
        ftr.props['note'] = `© ${name}`;
      }
      await writeFile(p, `${JSON.stringify(doc, null, 2)}\n`);
    }
  } catch {
    // Site files may not exist yet.
  }
  return true;
}

export async function markStoreConnected(storeId: string, adapterId?: string): Promise<void> {
  const store = await getStore(storeId);
  if (!store) return;
  const updated: StoreConfig = {
    ...store,
    stack: {
      ...store.stack,
      ...(adapterId ? { adapter: adapterId } : {}),
      hasCredentials: true,
    },
  };
  await upsertDbStore(updated).catch((err) => console.error('upsertDbStore failed:', err));
  const local = await readJsonArray(LOCAL_STORES_FILE);
  const idx = local.findIndex((e) => (e as { id?: string })?.id === storeId);
  if (idx >= 0) {
    local[idx] = updated;
    await writeFile(LOCAL_STORES_FILE, `${JSON.stringify(local, null, 2)}\n`);
  }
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
