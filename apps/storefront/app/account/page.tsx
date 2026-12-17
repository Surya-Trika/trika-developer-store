import type { Metadata } from 'next';
import Link from 'next/link';
import { getShopperUser } from '../../lib/auth';
import { loadStoreRequest } from '../../lib/store-request';
import { NotConnected, StoreShell } from '../store-shell';
import { ShopperAuthForms } from '../shopper-auth-forms';
import { shopperSignOutAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Account' };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; mode?: string }>;
}) {
  const { error, next, mode } = await searchParams;
  const { store, site, adapter, adapterError, cartId } = await loadStoreRequest();
  if (!adapter) return <NotConnected store={store} message={adapterError ?? 'Unknown error'} />;
  const shopper = await getShopperUser(store.id);
  const pkgs = store.stack.packages ?? [];
  const hasAuthChoice = pkgs.some((p) => p.startsWith('auth-'));
  const allowVtex = !hasAuthChoice || pkgs.includes('auth-vtex');
  const options = {
    accounts: allowVtex && Boolean(adapter.signIn),
    canRegister: allowVtex && Boolean(adapter.register),
    canOtp: allowVtex && Boolean(adapter.requestSignInCode),
    canGoogle: pkgs.includes('auth-google'),
  };
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/account';

  const context = { storeId: store.id, storeName: store.name, path: '/account', searchParams: {} };

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={null} context={context} cartId={cartId}>
      <section className="ts-section ts-account">
        <div className="ts-account__card ts-glass">
          {shopper ? (
            <>
              <span className="ts-pill">Signed in</span>
              <h1 className="ts-section__heading">Welcome, {shopper.name}</h1>
              <p className="ts-muted">
                {shopper.email} · {store.name}
                {shopper.kind === 'account' ? ` · ${adapter.info.label} account` : ' · details saved in this browser'}
              </p>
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
              <span className="ts-pill">{store.stack.adapter === 'vtex' ? 'VTEX ID Login' : 'Shopper account'}</span>
              <h1 className="ts-section__heading">{options.accounts ? `Sign in to ${store.name}` : `Your details for ${store.name}`}</h1>
              <p className="ts-muted">
                {store.stack.adapter === 'vtex'
                  ? `Sign in with your VTEX account to access ${store.name}.`
                  : options.accounts
                    ? 'Sign in with your account, or create one, for faster checkout.'
                    : 'Save your details for faster checkout.'}
              </p>
              <ShopperAuthForms options={options} next={safeNext} error={error} initialMode={mode === 'register' ? 'register' : 'signin'} />
            </>
          )}
        </div>
      </section>
    </StoreShell>
  );
}
