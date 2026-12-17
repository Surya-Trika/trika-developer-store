import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { api, ApiError, seg } from './api';

/**
 * The browser's session lives in the identity service (Redis). The cookie
 * holds only its random id: the Studio user, each store's shopper and each
 * store's cart id stay on the server.
 */
export const SESSION_ID_COOKIE = 'trika_sid';
const MAX_AGE = 60 * 60 * 24 * 30;

export interface SessionData {
  user: { name: string; email: string; picture?: string; provider: 'google' | 'google-demo' } | null;
  shoppers: Record<string, unknown>;
  carts: Record<string, string>;
}

async function sessionId(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_ID_COOKIE)?.value;
}

/** The current session, read once per request. Never throws: no session, or a backend outage, means signed out. */
export const getSession = cache(async (): Promise<SessionData | null> => {
  const sid = await sessionId();
  if (!sid) return null;
  try {
    return (await api.get<{ session: SessionData | null }>(`/identity/sessions/${seg(sid)}`)).session;
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 400)) console.error('Could not read the session', (error as Error).message);
    return null;
  }
});

/**
 * The session id, creating a session (and its cookie) when there is none.
 * Server actions and route handlers only: it may set a cookie.
 */
export async function ensureSessionId(): Promise<string> {
  const existing = await sessionId();
  if (existing) return existing;
  const { sid } = await api.post<{ sid: string }>('/identity/sessions');
  (await cookies()).set(SESSION_ID_COOKIE, sid, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env['NODE_ENV'] === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
  return sid;
}

/** Path of the current session in the identity service, or null when the browser has none yet. */
export async function sessionPath(): Promise<string | null> {
  const sid = await sessionId();
  return sid ? `/identity/sessions/${seg(sid)}` : null;
}
