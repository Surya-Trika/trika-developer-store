import { NextResponse, type NextRequest } from 'next/server';
import { adapterFor } from '../../../lib/stores';
import { currentCartId, currentStore, setCartId } from '../../../lib/request';
import { getShopperSession } from '../../../lib/shopper-session';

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
  // The cart id is kept in the shopper's session (identity service), not in a cookie of its own.
  let cartId = await currentCartId(store.id);
  if (!cartId || !(await adapter.getCart(cartId))) {
    // A signed-in shopper's cart is made theirs on platforms with customer accounts (Kibo).
    const shopper = await getShopperSession(store.id);
    cartId = (await adapter.createCart(shopper?.kind === 'account' ? shopper.auth : undefined)).id;
    await setCartId(store.id, cartId);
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

  return NextResponse.redirect(new URL('/cart', request.url), 303);
}
