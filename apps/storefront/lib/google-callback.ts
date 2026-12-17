import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ApiError } from './api';
import { getSessionUser, LEGACY_USER_COOKIE } from './auth';
import { startShopperSession } from './shopper-session';
import { exchangeGoogleCode } from './users';

/**
 * Google's redirect back to us. The identity service exchanges the code (it
 * holds the client secret), records the user and signs them in to this
 * browser's session. Both callback paths Google may be configured with use it.
 */
export async function handleGoogleCallback(request: NextRequest, callbackPath: string): Promise<NextResponse> {
  const code = request.nextUrl.searchParams.get('code');
  if (!code) return NextResponse.redirect(new URL('/login?error=oauth_failed', request.url));

  const redirectUri = new URL(callbackPath, request.url).toString();
  const nextPath = request.cookies.get('oauth_next')?.value ?? '';
  const storeId = request.cookies.get('oauth_store')?.value ?? '';

  try {
    const { storeCount } = await exchangeGoogleCode(code, redirectUri);
    if (storeId) {
      const user = await getSessionUser();
      if (user) {
        await startShopperSession(storeId, {
          kind: 'account',
          name: user.name,
          email: user.email,
          auth: { customerId: user.email, email: user.email },
        }).catch(() => undefined);
      }
    }
    const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : null;
    const target = safeNext ?? (storeCount > 0 ? '/studio/stores' : '/studio');
    const response = NextResponse.redirect(new URL(target, request.url));
    response.cookies.delete(LEGACY_USER_COOKIE);
    if (request.cookies.has('oauth_next')) response.cookies.delete('oauth_next');
    if (request.cookies.has('oauth_store')) response.cookies.delete('oauth_store');
    return response;
  } catch (error) {
    // identity replies with the old error codes (token_failed, userinfo_failed, no_email, oauth_failed).
    const reason = error instanceof ApiError && /^[a-z_]+$/.test(error.message) ? error.message : 'oauth_error';
    return NextResponse.redirect(new URL(`/login?error=${reason}`, request.url));
  }
}
