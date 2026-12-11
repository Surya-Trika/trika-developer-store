import { NextResponse, type NextRequest } from 'next/server';
import { adapterFor } from '../../../lib/stores';
import { cartCookie, currentStore } from '../../../lib/request';

/**
 * Cart form handler (no client JavaScript needed).
 * action=add: productId, quantity · action=update: lineId, quantity (0 removes).
 */
export async function POST(request: NextRequest) {
  const store = await currentStore();
  if (!store) return NextResponse.json({ error: 'No store selected' }, { status: 400 });
  const adapter = await adapterFor(store);
  const form = await request.formData();
  const action = String(form.get('action') ?? '');
  const quantity = Math.max(0, Math.min(20, Number(form.get('quantity')) || 0));
  const cookieName = cartCookie(store.id);

  let cartId = request.cookies.get(cookieName)?.value;
  if (!cartId || !(await adapter.getCart(cartId))) {
    cartId = (await adapter.createCart()).id;
  }

  if (action === 'add') {
    const productId = String(form.get('productId') ?? '');
    if (!productId || quantity < 1) return NextResponse.json({ error: 'productId and quantity are required' }, { status: 400 });
    await adapter.addToCart(cartId, productId, quantity);
  } else if (action === 'update') {
    const lineId = String(form.get('lineId') ?? '');
    if (!lineId) return NextResponse.json({ error: 'lineId is required' }, { status: 400 });
    await adapter.updateCartLine(cartId, lineId, quantity);
  } else {
    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  }

  const response = NextResponse.redirect(new URL('/cart', request.url), 303);
  response.cookies.set(cookieName, cartId, { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 });
  return response;
}
