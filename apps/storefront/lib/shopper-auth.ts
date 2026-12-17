import 'server-only';
import type { StoreConfig } from '@trika/page-schema';
import { endShopperSession, getShopperSession } from './shopper-session';
import { adapterFor } from './stores';

/** Ends a shopper's session: revokes it on the platform (Kibo refresh token), then clears the cookie. */
export async function signOutShopper(store: StoreConfig): Promise<void> {
  const session = await getShopperSession(store.id);
  if (session?.auth) {
    try {
      const adapter = await adapterFor(store);
      await adapter.signOut?.(session.auth);
    } catch (error) {
      // The local session ends regardless; the platform token expires on its own.
      console.error(`Platform sign-out failed for store ${store.id}`, error);
    }
  }
  await endShopperSession(store.id);
}
