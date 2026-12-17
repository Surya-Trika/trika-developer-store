import { randomBytes } from 'node:crypto';
import { kv } from '@trika/backend-core';
import type { UserSession } from './users';

/**
 * Server-side sessions in Redis. The browser's cookie holds only the random
 * session id, never the user's details. One session carries the Studio user,
 * the shopper signed in to each store, and each store's cart id.
 */
export interface Session {
  user: UserSession | null;
  /** Per store. Opaque to identity: the storefront decides what a shopper session holds. */
  shoppers: Record<string, unknown>;
  carts: Record<string, string>;
  createdAt: string;
}

const TTL_SECONDS = 60 * 60 * 24 * 30;
const key = (sid: string) => `session:${sid}`;

/** Session ids are 32 random bytes: anything else is rejected before touching Redis. */
export const isSessionId = (sid: string) => /^[A-Za-z0-9_-]{43}$/.test(sid);

export function newSessionId(): string {
  return randomBytes(32).toString('base64url');
}

const empty = (): Session => ({ user: null, shoppers: {}, carts: {}, createdAt: new Date().toISOString() });

export async function getSession(sid: string): Promise<Session | null> {
  const session = await kv().getJson<Session>(key(sid));
  if (session) await kv().touch(key(sid), TTL_SECONDS); // Sliding expiry: active sessions stay alive.
  return session;
}

/** Reads, changes and writes the session (creating it when missing). */
export async function updateSession(sid: string, change: (s: Session) => void): Promise<Session> {
  const session = (await kv().getJson<Session>(key(sid))) ?? empty();
  change(session);
  await kv().setJson(key(sid), session, TTL_SECONDS);
  return session;
}

export async function deleteSession(sid: string): Promise<void> {
  await kv().del(key(sid));
}
