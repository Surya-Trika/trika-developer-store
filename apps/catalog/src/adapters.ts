import type { CommerceAdapter } from '@trika/commerce-sdk';
import { adapters, getAdapterSettings, getStoreConfig } from '@trika/backend-core';

/**
 * One adapter per store, built from the settings studio hands out (env values
 * merged with the store's own encrypted account). Settings carry secrets, so
 * they stay in this process's memory and are never put in Redis.
 */
const SETTINGS_TTL_MS = 60_000;
const instances = new Map<string, { adapter: CommerceAdapter; expires: number }>();

function withSearchspringFallback(base: CommerceAdapter, fallback: CommerceAdapter): CommerceAdapter {
  return {
    ...base,
    async listProducts(q) {
      try {
        const res = await base.listProducts(q);
        if (res.items.length > 0) return res;
      } catch {
        // Fall back to Searchspring dummy catalog when primary platform has no products or fails.
      }
      return fallback.listProducts(q);
    },
    async listCategories() {
      try {
        const cats = await base.listCategories();
        if (cats.length > 0) return cats;
      } catch {
        // Fall back to Searchspring dummy categories.
      }
      return fallback.listCategories();
    },
    async getProduct(slug) {
      try {
        const product = await base.getProduct(slug);
        if (product) return product;
      } catch {
        // Fall back to Searchspring dummy product lookup.
      }
      return fallback.getProduct(slug);
    },
    async getCategory(slug) {
      try {
        const cat = await base.getCategory(slug);
        if (cat) return cat;
      } catch {
        // Fall back to Searchspring dummy category lookup.
      }
      return fallback.getCategory(slug);
    },
  };
}

export async function adapterFor(storeId: string): Promise<CommerceAdapter> {
  const hit = instances.get(storeId);
  if (hit && hit.expires > Date.now()) return hit.adapter;
  const [{ adapter: id, settings }, store] = await Promise.all([
    getAdapterSettings(storeId),
    getStoreConfig(storeId).catch(() => null),
  ]);
  const packages = store?.stack?.packages ?? [];
  const baseAdapter = adapters.create(id, settings);
  const adapter = packages.includes('custom-searchspring')
    ? withSearchspringFallback(baseAdapter, adapters.create('custom', { CUSTOM_PROVIDER: 'searchspring' }))
    : baseAdapter;
  instances.set(storeId, { adapter, expires: Date.now() + SETTINGS_TTL_MS });
  return adapter;
}

/** Drops the store's adapter so the next call reads its (changed) settings. */
export function forgetAdapter(storeId: string): void {
  instances.delete(storeId);
}

/** Adapter methods callable over HTTP. Anything not listed here is refused. */
export const CALLABLE = [
  'getProduct',
  'listProducts',
  'listCategories',
  'getCategory',
  'listLocations',
  'getCart',
  'createCart',
  'addToCart',
  'updateCartLine',
  'removeCartLine',
  'placeOrder',
  'getOrder',
  'listOrders',
  'ping',
  'signIn',
  'requestSignInCode',
  'verifySignInCode',
  'register',
  'signOut',
] as const;

export type CallableMethod = (typeof CALLABLE)[number];

/** Catalog reads: shared by every shopper, so cached in Redis for a short time. */
export const CACHEABLE = new Set<CallableMethod>(['getProduct', 'listProducts', 'listCategories', 'getCategory', 'listLocations']);

/** Optional methods, reported to the storefront so it knows what the platform supports. */
export const OPTIONAL: CallableMethod[] = [
  'placeOrder',
  'getOrder',
  'listOrders',
  'ping',
  'listLocations',
  'signIn',
  'requestSignInCode',
  'verifySignInCode',
  'register',
  'signOut',
];

/** HTTP status for the adapter errors callers act on; the error name travels with it. */
export function statusForAdapterError(name: string): number {
  switch (name) {
    case 'InvalidCredentialsError':
      return 401;
    case 'AccountExistsError':
    case 'AdapterConfigError':
      return 409;
    case 'NotSupportedError':
      return 501;
    default:
      return 502;
  }
}
