import { NextResponse, type NextRequest } from 'next/server';
import { googleOAuthConfig } from '../../../../lib/auth';

export async function GET(request: NextRequest) {
  const { configured, clientId } = await googleOAuthConfig();
  if (!configured || !clientId) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  const redirectUri = new URL('/api/auth/callback/google', request.url).toString();
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
  });
  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
}
