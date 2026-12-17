import 'server-only';
import { api } from './api';
import { getSession } from './session';
import { getShopperSession, type ShopperSession } from './shopper-session';

/** Cookies from before sessions moved to the identity service: only cleared now, never read. */
export const LEGACY_USER_COOKIE = 'trika_user';
export const LEGACY_SHOPPER_COOKIE = 'trika_shopper';

export interface UserSession {
  name: string;
  email: string;
  picture?: string;
  provider: 'google' | 'google-demo';
}

/** Whether Google sign-in is set up (the client secret stays in the identity service). */
export async function googleOAuthConfig(): Promise<{ configured: boolean; clientId: string | null }> {
  try {
    return await api.get<{ configured: boolean; clientId: string | null }>('/identity/oauth/google/config');
  } catch {
    return { configured: false, clientId: null };
  }
}

export async function isGoogleOAuthConfigured(): Promise<boolean> {
  return (await googleOAuthConfig()).configured;
}

/**
 * The demo sign-in takes any name and email without a password, so it is only
 * for development: in production it is off unless ALLOW_DEMO_SIGN_IN=true (for
 * a throwaway demo deployment). Otherwise anyone could sign in as a store's owner.
 */
export function isDemoSignInAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env['ALLOW_DEMO_SIGN_IN'] === 'true';
}

/** The Studio user signed in to this browser, or null. */
export async function getSessionUser(): Promise<UserSession | null> {
  return (await getSession())?.user ?? null;
}

/** The shopper signed in to this store (name and email for display and checkout), or null. */
export async function getShopperUser(storeId: string): Promise<ShopperSession | null> {
  return getShopperSession(storeId);
}
