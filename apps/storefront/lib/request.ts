import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import type { StoreConfig } from '@trika/page-schema';
import { api, seg } from './api';
import { ensureSessionId, getSession, sessionPath } from './session';
import { resolveStore } from './stores';

/** The store for the current request (set by proxy.ts from ?store, cookie or hostname), or null. */
export const currentStore = cache(async (): Promise<StoreConfig | null> => {
  const [h, c] = await Promise.all([headers(), cookies()]);
  const refererMatch = (h.get('referer') ?? '').match(/\/studio\/([^/?#]+)\/edit/);
  const id = h.get('x-store-id') || c.get('store')?.value || c.get('embed_preview')?.value || refererMatch?.[1] || null;
  return resolveStore(id, h.get('host'));
});

/** The shopper's cart for this store, kept in their session (identity service, Redis). */
export async function currentCartId(storeId: string): Promise<string | undefined> {
  return (await getSession())?.carts[storeId];
}

/** Remembers the cart. Server actions and route handlers only (may create the session cookie). */
export async function setCartId(storeId: string, cartId: string): Promise<void> {
  const sid = await ensureSessionId();
  await api.put(`/identity/sessions/${seg(sid)}/carts/${seg(storeId)}`, { cartId });
}

export async function clearCartId(storeId: string): Promise<void> {
  const path = await sessionPath();
  if (path) await api.delete(`${path}/carts/${seg(storeId)}`);
}
