import { NextResponse, type NextRequest } from 'next/server';

/**
 * Runs before every request. Works out which store is being asked for and
 * passes it on as the x-store-id header. In development, "?store=<id>" picks
 * a store and remembers it in a cookie, so one server can preview every store.
 */
export function proxy(request: NextRequest) {
  const fromQuery = request.nextUrl.searchParams.get('store');
  const previewParam = request.nextUrl.searchParams.get('preview');
  const isEmbed = request.nextUrl.searchParams.get('embed') === '1';
  const embedStore = request.cookies.get('embed_preview')?.value;
  const isIframe = isEmbed || request.headers.get('sec-fetch-dest') === 'iframe';
  const isRootLanding = request.nextUrl.pathname === '/' && !fromQuery && !isIframe;
  const storeId = isRootLanding ? '' : (fromQuery ?? request.cookies.get('store')?.value ?? embedStore ?? '');

  const headers = new Headers(request.headers);
  headers.set('x-store-id', storeId);

  const response = NextResponse.next({ request: { headers } });
  if (fromQuery) response.cookies.set('store', fromQuery, { path: '/', sameSite: 'lax' });
  else if (isRootLanding && request.cookies.has('store')) response.cookies.delete('store');

  if (isEmbed) {
    if (previewParam === 'draft' && storeId) {
      response.cookies.set('embed_preview', storeId, { path: '/', sameSite: 'lax' });
    } else if (previewParam === 'live' && request.cookies.has('embed_preview')) {
      response.cookies.delete('embed_preview');
    }
  } else {
    if (previewParam === 'draft' && storeId) {
      response.cookies.set('preview_store', storeId, { path: '/', sameSite: 'lax' });
    } else if (
      isRootLanding ||
      previewParam === 'live' ||
      (fromQuery && previewParam !== 'draft') ||
      request.nextUrl.pathname.startsWith('/studio')
    ) {
      if (request.cookies.has('preview_store')) response.cookies.delete('preview_store');
    }
    if (isRootLanding || previewParam === 'live' || (fromQuery && previewParam !== 'draft') || (!isIframe && request.cookies.has('embed_preview'))) {
      if (request.cookies.has('embed_preview')) response.cookies.delete('embed_preview');
    }
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
