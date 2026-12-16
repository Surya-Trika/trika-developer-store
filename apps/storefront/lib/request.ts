import 'server-only';
import { cookies, headers } from 'next/headers';
import type { StoreConfig } from '@trika/page-schema';
import { resolveStore } from './stores';

/** The store for the current request (set by proxy.ts from ?store, cookie or hostname), or null. */
export async function currentStore(): Promise<StoreConfig | null> {
  const [h, c] = await Promise.all([headers(), cookies()]);
  const refererMatch = (h.get('referer') ?? '').match(/\/studio\/([^/?#]+)\/edit/);
  const id = h.get('x-store-id') || c.get('store')?.value || c.get('embed_preview')?.value || refererMatch?.[1] || null;
  return resolveStore(id, h.get('host'));
}

export const cartCookie = (storeId: string) => `cart_${storeId}`;

export async function currentCartId(storeId: string): Promise<string | undefined> {
  return (await cookies()).get(cartCookie(storeId))?.value;
}
