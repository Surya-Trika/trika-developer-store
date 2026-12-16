import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, isGoogleOAuthConfigured, type UserSession } from '../../../../../lib/auth';
import { countUserStores, upsertUser } from '../../../../../lib/db';

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (!code || !isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/login?error=oauth_failed', request.url));
  }

  const redirectUri = new URL('/api/auth/callback/google', request.url).toString();
  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env['GOOGLE_CLIENT_ID']!,
        client_secret: process.env['GOOGLE_CLIENT_SECRET']!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL('/login?error=token_failed', request.url));
    }
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) {
      return NextResponse.redirect(new URL('/login?error=userinfo_failed', request.url));
    }
    const profile = (await userRes.json()) as { name?: string; email?: string; picture?: string };
    if (!profile.email) {
      return NextResponse.redirect(new URL('/login?error=no_email', request.url));
    }

    const session: UserSession = {
      name: profile.name || profile.email.split('@')[0] || 'Google User',
      email: profile.email,
      picture: profile.picture,
      provider: 'google',
    };

    await upsertUser(session).catch((err) => console.error('upsertUser failed:', err));
    const storeCount = await countUserStores(session.email).catch(() => 0);

    const response = NextResponse.redirect(new URL(storeCount > 0 ? '/studio/stores' : '/studio', request.url));
    response.cookies.set(SESSION_COOKIE, JSON.stringify(session), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch {
    return NextResponse.redirect(new URL('/login?error=oauth_error', request.url));
  }
}
