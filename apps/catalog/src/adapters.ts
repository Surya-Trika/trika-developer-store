import type { CommerceAdapter } from '@trika/commerce-sdk';
import { adapters, getAdapterSettings } from '@trika/backend-core';

/**
 * One adapter per store, built from the settings studio hands out (env values
 * merged with the store's own encrypted account). Settings carry secrets, so
 * they stay in this process's memory and are never put in Redis.
 */
const SETTINGS_TTL_MS = 60_000;
const instances = new Map<string, { adapter: CommerceAdapter; expires: number }>();

export async function adapterFor(storeId: string): Promise<CommerceAdapter> {
  const hit = instances.get(storeId);
  if (hit && hit.expires > Date.now()) return hit.adapter;
  const { adapter: id, settings } = await getAdapterSettings(storeId);
  const adapter = adapters.create(id, settings);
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
  'register',
  'signOut',
] as const;

export type CallableMethod = (typeof CALLABLE)[number];

/** Catalog reads: shared by every shopper, so cached in Redis for a short time. */
export const CACHEABLE = new Set<CallableMethod>(['getProduct', 'listProducts', 'listCategories', 'getCategory', 'listLocations']);

/** Optional methods, reported to the storefront so it knows what the platform supports. */
export const OPTIONAL: CallableMethod[] = ['placeOrder', 'getOrder', 'listOrders', 'ping', 'listLocations', 'signIn', 'register', 'signOut'];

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
