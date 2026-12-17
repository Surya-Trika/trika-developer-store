import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { ApiError } from './api';
import { LEGACY_USER_COOKIE } from './auth';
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
  try {
    const { storeCount } = await exchangeGoogleCode(code, redirectUri);
    const response = NextResponse.redirect(new URL(storeCount > 0 ? '/studio/stores' : '/studio', request.url));
    response.cookies.delete(LEGACY_USER_COOKIE);
    return response;
  } catch (error) {
    // identity replies with the old error codes (token_failed, userinfo_failed, no_email, oauth_failed).
    const reason = error instanceof ApiError && /^[a-z_]+$/.test(error.message) ? error.message : 'oauth_error';
    return NextResponse.redirect(new URL(`/login?error=${reason}`, request.url));
  }
}
