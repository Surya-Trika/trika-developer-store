import 'server-only';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { CommerceAdapter } from '@trika/commerce-sdk';
import type { SiteVersion, StoreConfig } from '@trika/page-schema';
import { currentCartId, currentStore } from './request';
import { getSiteForRequest } from './site-store';
import { adapterFor } from './stores';

export interface StoreRequest {
  store: StoreConfig;
  site: SiteVersion;
  adapter: CommerceAdapter | null;
  adapterError: string | null;
  cartId: string | undefined;
}

/** Loads the store, live site, adapter and cart for pages outside the page builder (checkout, orders). */
export async function loadStoreRequest(): Promise<StoreRequest> {
  const store = await currentStore();
  if (!store) {
    const isEmbed = Boolean((await cookies()).get('embed_preview')?.value);
    if (isEmbed) notFound();
    redirect('/studio');
  }
  const [site, cartId] = await Promise.all([getSiteForRequest(store, false), currentCartId(store.id)]);
  try {
    return { store, site, adapter: await adapterFor(store), adapterError: null, cartId };
  } catch (error) {
    return { store, site, adapter: null, adapterError: (error as Error).message, cartId };
  }
}
