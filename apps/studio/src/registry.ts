import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { StoreConfigSchema, type StoreConfig } from '@trika/page-schema';
import { adapters, DATA_DIR, emit, forgetStoreConfig, TOPICS } from '@trika/backend-core';
import { deleteDbStore, getDbStoreOwner, listDbStores, upsertDbStore } from './store-db';
import { loadStoreSecrets } from './secrets';

/** Demo stores that ship with the repo. */
const DEMO_STORES_FILE = path.join(DATA_DIR, 'stores.json');
/** Stores created in the Studio. Ignored by git, so pulling new code never clashes with them. */
const LOCAL_STORES_FILE = path.join(DATA_DIR, 'stores.local.json');

const DEMO_IDS = new Set(['atelier-demo', 'street-demo', 'vtex-demo', 'kibo-demo']);

export function isBuiltInDemoStore(id: string): boolean {
  return DEMO_IDS.has(id);
}

async function readJsonArray(file: string): Promise<unknown[]> {
  try {
    const data = JSON.parse(await readFile(file, 'utf8')) as unknown;
    return Array.isArray(data) ? data : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`Could not read ${file}`, error);
    return [];
  }
}

async function writeJsonArray(file: string, entries: unknown[]): Promise<void> {
  await writeFile(file, `${JSON.stringify(entries, null, 2)}\n`);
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
 * Store configs: the demo stores, the stores created in the Studio, and the
 * stores in Postgres. Read per request so new stores need no restart. A broken
 * entry is skipped and logged instead of taking every page down.
 */
export async function listStores(): Promise<StoreConfig[]> {
  const dbStores = await listDbStores().catch((error) => {
    console.error('listDbStores failed:', (error as Error).message);
    return [];
  });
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

/** Saves a store created in the Studio to Postgres and the local (git-ignored) store list. */
export async function addLocalStore(store: StoreConfig, ownerEmail?: string): Promise<void> {
  await upsertDbStore(store, ownerEmail).catch((err) => console.error('upsertDbStore failed:', err));
  const local = await readJsonArray(LOCAL_STORES_FILE);
  // The owner is kept beside the config (StoreConfigSchema drops it when the store is read), so it works without Postgres.
  local.push(ownerEmail ? { ...store, ownerEmail: ownerEmail.toLowerCase() } : store);
  await writeJsonArray(LOCAL_STORES_FILE, local);
  await forgetStoreConfig(store.id);
  await emit(TOPICS.stores, { type: 'store.created', storeId: store.id, ownerEmail }, store.id);
}

/**
 * Who may manage the store: the email it was created under, from Postgres when
 * it is set up, else from the local store list. Null for stores with no recorded
 * owner (the built-in demos, and stores made before owners were kept locally).
 */
export async function getStoreOwner(storeId: string): Promise<string | null> {
  const fromDb = await getDbStoreOwner(storeId).catch((err) => {
    console.error('getDbStoreOwner failed:', (err as Error).message);
    return undefined;
  });
  if (fromDb) return fromDb;
  const entry = (await readJsonArray(LOCAL_STORES_FILE)).find((e) => (e as { id?: string })?.id === storeId) as
    | { ownerEmail?: unknown }
    | undefined;
  return typeof entry?.ownerEmail === 'string' && entry.ownerEmail ? entry.ownerEmail.toLowerCase() : null;
}

/** Replaces a store's config wherever it is kept. */
async function saveStore(updated: StoreConfig): Promise<void> {
  await upsertDbStore(updated).catch((err) => console.error('upsertDbStore failed:', err));
  for (const file of [LOCAL_STORES_FILE, DEMO_STORES_FILE]) {
    const entries = await readJsonArray(file);
    const idx = entries.findIndex((e) => (e as { id?: string })?.id === updated.id);
    if (idx >= 0) {
      const ownerEmail = (entries[idx] as { ownerEmail?: string }).ownerEmail;
      entries[idx] = ownerEmail ? { ...updated, ownerEmail } : updated;
      await writeJsonArray(file, entries);
    }
  }
  await forgetStoreConfig(updated.id);
}

/** Updates a store's selected packages/integrations and notifies downstream services. */
export async function updateStorePackages(storeId: string, packages: string[]): Promise<boolean> {
  const store = await getStore(storeId);
  if (!store) return false;
  const updated: StoreConfig = {
    ...store,
    stack: { ...store.stack, packages: [...new Set(packages)] },
  };
  await saveStore(updated);
  await emit(TOPICS.stores, { type: 'store.connected', storeId }, storeId);
  return true;
}

/** Deletes a user-created store and its encrypted secrets. Its site files are removed by cms (store.deleted). */
export async function deleteStore(storeId: string): Promise<boolean> {
  if (DEMO_IDS.has(storeId)) return false;

  let removed = false;
  for (const file of [LOCAL_STORES_FILE, DEMO_STORES_FILE]) {
    const entries = await readJsonArray(file);
    const next = entries.filter((e) => (e as { id?: string })?.id !== storeId);
    if (next.length !== entries.length) {
      await writeJsonArray(file, next);
      removed = true;
    }
  }
  await deleteDbStore(storeId).catch((err) => console.error('deleteDbStore failed:', err));
  const safeId = storeId.replace(/[^a-z0-9-]/g, '');
  if (safeId) {
    await rm(path.join(DATA_DIR, 'secrets', `${safeId}.json`), { force: true });
    await rm(path.join(DATA_DIR, 'generations', `${safeId}.json`), { force: true });
  }
  await forgetStoreConfig(storeId);
  await emit(TOPICS.stores, { type: 'store.deleted', storeId }, storeId);
  return removed;
}

/** Renames a store. cms updates the logo and footer text in its site files (store.renamed). */
export async function renameStore(storeId: string, newName: string): Promise<boolean> {
  const name = newName.trim().slice(0, 40);
  if (name.length < 2 || DEMO_IDS.has(storeId)) return false;
  const store = await getStore(storeId);
  if (!store) return false;
  if (store.name === name) return true;
  await saveStore({ ...store, name });
  await emit(TOPICS.stores, { type: 'store.renamed', storeId, oldName: store.name, newName: name }, storeId);
  return true;
}

export async function markStoreConnected(storeId: string): Promise<void> {
  const store = await getStore(storeId);
  if (!store) return;
  await saveStore({ ...store, stack: { ...store.stack, hasCredentials: true } });
  await emit(TOPICS.stores, { type: 'store.connected', storeId }, storeId);
}

/**
 * Settings for the store's adapter: the env variables named in the config,
 * overridden by the store's own encrypted settings saved by the Studio.
 */
export async function adapterSettingsFor(store: StoreConfig): Promise<Record<string, string | undefined>> {
  const fromEnv: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(store.stack.env).map(([key, envName]) => [key, process.env[envName]]),
  );
  const own = store.stack.hasCredentials ? await loadStoreSecrets(store.id) : {};
  // A store with its own settings never borrows the server's secrets (they would go to the store's hosts).
  if (Object.values(own).some(Boolean)) {
    const info = adapters.list().find((a) => a.id === store.stack.adapter);
    for (const s of info?.settings ?? []) if (s.secret) delete fromEnv[s.key];
  }
  return { ...fromEnv, ...own };
}
