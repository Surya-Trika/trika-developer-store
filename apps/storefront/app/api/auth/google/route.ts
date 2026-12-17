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

  const fromStorefront = request.nextUrl.searchParams.get('from') === 'storefront';
  const nextParam = request.nextUrl.searchParams.get('next');
  const referer = request.headers.get('referer') ?? '';
  const embedStore = request.cookies.get('embed_preview')?.value ?? '';
  const cookieStore = request.cookies.get('store')?.value ?? '';

  let nextPath = '';
  let storeId = '';

  if (nextParam && nextParam.startsWith('/') && !nextParam.startsWith('//')) {
    nextPath = nextParam;
  } else if (fromStorefront) {
    const editMatch = referer.match(/\/studio\/([^/?#]+)\/edit/);
    if (editMatch?.[1]) {
      storeId = editMatch[1];
      nextPath = `/studio/${storeId}/edit`;
    } else if (embedStore) {
      storeId = embedStore;
      nextPath = `/studio/${embedStore}/edit`;
    } else if (cookieStore) {
      storeId = cookieStore;
      nextPath = `/?store=${encodeURIComponent(cookieStore)}`;
    }
  }

  const response = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  if (nextPath) response.cookies.set('oauth_next', nextPath, { httpOnly: true, path: '/', sameSite: 'lax', maxAge: 600 });
  if (storeId) response.cookies.set('oauth_store', storeId, { httpOnly: true, path: '/', sameSite: 'lax', maxAge: 600 });
  return response;
}
