import type { Metadata } from 'next';
import Link from 'next/link';
import { getShopperUser } from '../../lib/auth';
import { loadStoreRequest } from '../../lib/store-request';
import { NotConnected, StoreShell } from '../store-shell';
import { shopperSignInAction, shopperSignOutAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  const [{ store, site, adapter, adapterError, cartId }, shopper] = await Promise.all([
    loadStoreRequest(),
    getShopperUser(),
  ]);
  if (!adapter) return <NotConnected store={store} message={adapterError ?? 'Unknown error'} />;

  const context = { storeId: store.id, storeName: store.name, path: '/account', searchParams: {} };

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={null} context={context} cartId={cartId}>
      <section className="ts-section ts-account">
        <div className="ts-account__card ts-glass">
          {shopper ? (
            <>
              <span className="ts-pill">Signed in</span>
              <h1 className="ts-section__heading">Welcome, {shopper.name}</h1>
              <p className="ts-muted">{shopper.email} · {store.name}</p>
              <div className="ts-account__actions">
                <Link href={`/?store=${store.id}`} className="ts-button">Continue shopping</Link>
                <Link href="/cart" className="ts-button ts-button--light">View cart</Link>
                <Link href="/checkout" className="ts-button ts-button--light">Checkout</Link>
              </div>
              <form action={shopperSignOutAction}>
                <button type="submit" className="ts-link">Sign out</button>
              </form>
            </>
          ) : (
            <>
              <span className="ts-pill">Shopper account</span>
              <h1 className="ts-section__heading">Sign in to {store.name}</h1>
              <p className="ts-muted">Sign in to save your details for faster checkout.</p>
              {error && <p className="ts-form-error" role="alert">{error}</p>}
              <form action={shopperSignInAction} className="ts-account__form">
                {next && <input type="hidden" name="next" value={next} />}
                <label className="ts-account__field">
                  Full name
                  <input name="name" type="text" required minLength={2} placeholder="e.g. Priya Nair" />
                </label>
                <label className="ts-account__field">
                  Email address
                  <input name="email" type="email" required placeholder="e.g. priya@example.com" />
                </label>
                <button type="submit" className="ts-button">Sign in</button>
              </form>
            </>
          )}
        </div>
      </section>
    </StoreShell>
  );
}
