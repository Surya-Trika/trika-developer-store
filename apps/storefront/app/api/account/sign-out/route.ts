import { NextResponse, type NextRequest } from 'next/server';
import { LEGACY_SHOPPER_COOKIE } from '../../../../lib/auth';
import { currentStore } from '../../../../lib/request';
import { signOutShopper } from '../../../../lib/shopper-auth';

/**
 * Sign-out form handler for the store header (no client JavaScript needed).
 * Cross-site posts are refused, so another site cannot sign shoppers out.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) {
    return NextResponse.json({ error: 'Cross-site request refused' }, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const nextRaw = String(form?.get('next') ?? '/');
  const next = nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : '/';

  const store = await currentStore();
  if (store) await signOutShopper(store);
  const response = NextResponse.redirect(new URL(next, request.url), 303);
  response.cookies.delete(LEGACY_SHOPPER_COOKIE);
  return response;
}
