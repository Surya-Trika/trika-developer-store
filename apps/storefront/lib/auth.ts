import 'server-only';
import { cookies } from 'next/headers';

export const SESSION_COOKIE = 'trika_user';
export const SHOPPER_COOKIE = 'trika_shopper';

export interface UserSession {
  name: string;
  email: string;
  picture?: string;
  provider: 'google' | 'google-demo';
}

export interface ShopperSession {
  name: string;
  email: string;
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(process.env['GOOGLE_CLIENT_ID'] && process.env['GOOGLE_CLIENT_SECRET']);
}

export async function getSessionUser(): Promise<UserSession | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<UserSession>;
    if (!parsed.email || !parsed.name) return null;
    return {
      name: parsed.name,
      email: parsed.email,
      picture: parsed.picture,
      provider: parsed.provider === 'google' ? 'google' : 'google-demo',
    };
  } catch {
    return null;
  }
}

export async function getShopperUser(): Promise<ShopperSession | null> {
  const raw = (await cookies()).get(SHOPPER_COOKIE)?.value;
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ShopperSession>;
    if (!parsed.email || !parsed.name) return null;
    return { name: parsed.name, email: parsed.email };
  } catch {
    return null;
  }
}
