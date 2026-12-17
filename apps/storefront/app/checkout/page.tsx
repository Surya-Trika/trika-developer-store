import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { formatMoney } from '@trika/commerce-sdk';
import { getShopperUser } from '../../lib/auth';
import { loadStoreRequest } from '../../lib/store-request';
import { NotConnected, StoreShell } from '../store-shell';
import { placeOrderAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Checkout' };

const PAYMENT_LABELS: Record<string, { label: string; note: string }> = {
  card: { label: 'Card', note: 'Demo: no real payment is taken' },
  upi: { label: 'UPI', note: 'Demo: no real payment is taken' },
  'cash-on-delivery': { label: 'Cash on delivery', note: 'Pay when the order arrives' },
  platform: { label: 'Platform checkout', note: "Payment on the platform's own checkout" },
};

export default async function CheckoutPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [{ store, site, adapter, adapterError, cartId }] = await Promise.all([
    loadStoreRequest(),
  ]);
  const shopper = await getShopperUser(store.id);
  if (!adapter) return <NotConnected store={store} message={adapterError ?? 'Unknown error'} />;

  // Platforms with their own checkout (VTEX) take over from here.
  if (cartId && adapter.hostedCheckoutUrl) redirect(adapter.hostedCheckoutUrl(cartId));

  const cart = cartId ? await adapter.getCart(cartId).catch(() => null) : null;
  if (!cart || cart.lines.length === 0) redirect('/cart');

  const context = { storeName: store.name, path: '/checkout', searchParams: {} };
  const payments = store.checkout.payments.filter((p) => p !== 'platform');

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={null} context={context} cartId={cartId}>
      <section className="ts-section ts-checkout">
        <h1 className="ts-section__heading">Checkout</h1>
        {!adapter.placeOrder ? (
          <p className="ts-muted">
            Checkout for {adapter.info.label} is not available in this version yet. Your cart is saved on the platform.
          </p>
        ) : (
          <div className="ts-checkout__grid">
            <form action={placeOrderAction} className="ts-checkout__form">
              {error && <p className="ts-form-error" role="alert">{error}</p>}
              <fieldset>
                <legend>Contact</legend>
                <label>Email<input name="email" type="email" autoComplete="email" defaultValue={shopper?.email ?? ''} required /></label>
                <label>Phone (optional)<input name="phone" type="tel" autoComplete="tel" /></label>
              </fieldset>
              <fieldset>
                <legend>Shipping address</legend>
                <label>Full name<input name="name" autoComplete="name" defaultValue={shopper?.name ?? ''} required /></label>
                <label>Address<input name="line1" autoComplete="address-line1" required /></label>
                <label>Apartment, suite (optional)<input name="line2" autoComplete="address-line2" /></label>
                <div className="ts-checkout__row">
                  <label>City<input name="city" autoComplete="address-level2" required /></label>
                  <label>Postal code<input name="postalCode" autoComplete="postal-code" required /></label>
                </div>
                <label>Country<input name="country" autoComplete="country-name" defaultValue="India" required /></label>
              </fieldset>
              <fieldset>
                <legend>Payment</legend>
                {payments.map((p, i) => (
                  <label key={p} className="ts-checkout__pay">
                    <input type="radio" name="paymentMethod" value={p} defaultChecked={i === 0} required />
                    <span>
                      <strong>{PAYMENT_LABELS[p]?.label ?? p}</strong>
                      <small className="ts-muted">{PAYMENT_LABELS[p]?.note}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <button className="ts-button" type="submit">Place order</button>
            </form>
            <aside className="ts-checkout__summary">
              <h2>Order summary</h2>
              <ul>
                {cart.lines.map((l) => (
                  <li key={l.id}>
                    <span>{l.name} × {l.quantity}</span>
                    <span>{formatMoney(l.total)}</span>
                  </li>
                ))}
              </ul>
              <p className="ts-checkout__total"><span>Subtotal</span><strong>{formatMoney(cart.subtotal)}</strong></p>
              <p className="ts-muted">Shipping is worked out when you place the order.</p>
            </aside>
          </div>
        )}
      </section>
    </StoreShell>
  );
}
