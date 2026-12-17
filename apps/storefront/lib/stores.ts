import 'server-only';
import type { AdapterInfo, CommerceAdapter } from '@trika/commerce-sdk';
import type { StoreConfig } from '@trika/page-schema';
import { api, orNull, seg } from './api';
import { describeAdapter, remoteAdapter } from './remote-adapter';
import type { StackOption } from './studio-types';

/** Store configs live in the studio service; these are thin calls to it through the gateway. */

const DEMO_IDS = new Set(['atelier-demo', 'street-demo', 'vtex-demo', 'kibo-demo']);

export function isBuiltInDemoStore(id: string): boolean {
  return DEMO_IDS.has(id);
}

export async function listStores(): Promise<StoreConfig[]> {
  return api.get<StoreConfig[]>('/studio/stores');
}

export async function getStore(id: string): Promise<StoreConfig | undefined> {
  return (await orNull(api.get<StoreConfig>(`/studio/stores/${seg(id)}`))) ?? undefined;
}

/** Picks the store for a request: explicit id first, then hostname, then DEFAULT_STORE_ID (in studio). */
export async function resolveStore(storeId: string | null, host: string | null): Promise<StoreConfig | null> {
  const q = new URLSearchParams();
  if (storeId) q.set('id', storeId);
  if (host) q.set('host', host);
  return (await api.get<{ store: StoreConfig | null }>(`/studio/stores/resolve?${q}`)).store;
}

export async function renameStore(storeId: string, newName: string): Promise<boolean> {
  try {
    await api.patch(`/studio/stores/${seg(storeId)}`, { name: newName.trim().slice(0, 40) });
    return true;
  } catch {
    return false;
  }
}

export async function updateStorePackages(storeId: string, packages: string[]): Promise<void> {
  await api.put(`/studio/stores/${seg(storeId)}/packages`, { packages });
}

export async function deleteStore(storeId: string): Promise<boolean> {
  return (await api.delete<{ removed: boolean }>(`/studio/stores/${seg(storeId)}`)).removed;
}

/** The store's commerce platform, running in the catalog service. Throws when it is not connected. */
export async function adapterFor(store: Pick<StoreConfig, 'id'>): Promise<CommerceAdapter & { storeId: string; hasCms: boolean }> {
  return remoteAdapter(store.id, await describeAdapter(store.id));
}

/** Whether the store's content CMS (Kibo CMS) is connected. */
export async function hasCms(store: Pick<StoreConfig, 'id'>): Promise<boolean> {
  try {
    return (await describeAdapter(store.id)).hasCms;
  } catch {
    return false;
  }
}

export interface SetupOptions {
  stacks: StackOption[];
  adapters: AdapterInfo[];
  ai: { gemini: { ready: boolean; model: string }; claude: { ready: boolean; model: string }; ollamaModel: string };
}

/** Platforms, their settings and the AI providers, for the wizard and the connect forms. */
export async function setupOptions(): Promise<SetupOptions> {
  return api.get<SetupOptions>('/studio/setup/options');
}

export async function adapterInfos(): Promise<AdapterInfo[]> {
  return (await setupOptions()).adapters;
}

/** The store's saved platform account. Secret values come back masked. */
export interface StoreAccount {
  values: Record<string, string>;
  env: { VTEX_ACCOUNT: string | null; KIBO_API_HOST: string | null };
  defaultVtexAccount: string;
}

export async function storeAccount(storeId: string): Promise<StoreAccount> {
  return api.get<StoreAccount>(`/studio/stores/${seg(storeId)}/account`);
}
