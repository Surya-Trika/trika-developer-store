import 'server-only';
import type { ShopperAuth } from '@trika/commerce-sdk';
import { api, seg } from './api';
import { ensureSessionId, getSession, sessionPath } from './session';

/**
 * Shopper sessions, one per store: a shopper signed in to one store's platform
 * is not signed in anywhere else. They are kept in the identity service
 * (Redis) under the browser's session id, so the platform tokens inside them
 * (e.g. Kibo's) never reach the browser.
 */
export interface ShopperSession {
  storeId: string;
  name: string;
  email: string;
  /** "account": signed in with the platform. "guest": details saved for checkout only (platforms without accounts). */
  kind: 'account' | 'guest';
  auth?: ShopperAuth;
  /** Epoch milliseconds. */
  expiresAt: number;
}

const DAY = 24 * 60 * 60 * 1000;
const MAX_AGE = 30 * DAY;

/** The shopper signed in to this store, or null. Safe to call while rendering. */
export async function getShopperSession(storeId: string): Promise<ShopperSession | null> {
  const session = (await getSession())?.shoppers[storeId] as ShopperSession | undefined;
  if (!session || session.storeId !== storeId || !(session.expiresAt > Date.now())) return null;
  return session;
}

/** Starts a session. Server actions and route handlers only (it may set the session cookie). */
export async function startShopperSession(storeId: string, details: Omit<ShopperSession, 'storeId' | 'expiresAt'>): Promise<void> {
  const expiresAt = Math.min(Date.now() + MAX_AGE, details.auth?.refreshTokenExpiresAt ?? Infinity);
  const shopper: ShopperSession = { ...details, storeId, expiresAt };
  const sid = await ensureSessionId();
  await api.put(`/identity/sessions/${seg(sid)}/shoppers/${seg(storeId)}`, { shopper });
}

/** Ends the session in this browser. */
export async function endShopperSession(storeId: string): Promise<void> {
  const path = await sessionPath();
  if (path) await api.delete(`${path}/shoppers/${seg(storeId)}`);
}
