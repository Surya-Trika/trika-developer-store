import { NextResponse, type NextRequest } from 'next/server';

/**
 * Runs before every request. Works out which store is being asked for and
 * passes it on as the x-store-id header. In development, "?store=<id>" picks
 * a store and remembers it in a cookie, so one server can preview every store.
 */
export function proxy(request: NextRequest) {
  const fromQuery = request.nextUrl.searchParams.get('store');
  const isRootLanding = request.nextUrl.pathname === '/' && !fromQuery;
  const storeId = isRootLanding ? '' : (fromQuery ?? request.cookies.get('store')?.value ?? '');

  const headers = new Headers(request.headers);
  headers.set('x-store-id', storeId);

  const response = NextResponse.next({ request: { headers } });
  if (fromQuery) response.cookies.set('store', fromQuery, { path: '/', sameSite: 'lax' });
  else if (isRootLanding && request.cookies.has('store')) response.cookies.delete('store');
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
