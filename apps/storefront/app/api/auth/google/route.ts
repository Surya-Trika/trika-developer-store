import { NextResponse, type NextRequest } from 'next/server';
import { isGoogleOAuthConfigured } from '../../../../lib/auth';

export async function GET(request: NextRequest) {
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  const clientId = process.env['GOOGLE_CLIENT_ID']!;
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
