'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { shopperSignOutAction } from './account/actions';
import { ShopperAuthForms, type ShopperAuthOptions } from './shopper-auth-forms';

interface Props {
  storeName: string;
  /** Display details only: the session's tokens stay on the server. */
  shopper: { name: string; email: string } | null;
  options: ShopperAuthOptions;
}

export function ShopperAuthModal({ storeName, shopper, options }: Props) {
  const [open, setOpen] = useState(false);
  const [nextUrl, setNextUrl] = useState('/');

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const trigger = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-shopper-signin], [data-shopper-account]');
      if (!trigger) return;
      e.preventDefault();
      setNextUrl(`${window.location.pathname}${window.location.search}`);
      setOpen(true);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!open) return null;

  return (
    <div
      className="ts-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={shopper ? 'Shopper account' : `Sign in to ${storeName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div className="ts-modal">
        <button type="button" className="ts-modal__close" onClick={() => setOpen(false)} aria-label="Close">
          ✕
        </button>

        {shopper ? (
          <>
            <span className="ts-pill">Signed in</span>
            <h2 className="ts-section__heading">Welcome, {shopper.name}</h2>
            <p className="ts-muted">{shopper.email} · {storeName}</p>
            <div className="ts-account__actions">
              <Link href="/cart" className="ts-button" onClick={() => setOpen(false)}>View cart</Link>
              <Link href="/checkout" className="ts-button ts-button--light" onClick={() => setOpen(false)}>Checkout</Link>
            </div>
            <form action={shopperSignOutAction}>
              <input type="hidden" name="next" value={nextUrl} />
              <button type="submit" className="ts-link">Sign out</button>
            </form>
          </>
        ) : (
          <>
            <span className="ts-pill">Shopper account</span>
            <h2 className="ts-section__heading">{options.accounts ? `Sign in to ${storeName}` : `Your details for ${storeName}`}</h2>
            <p className="ts-muted">{options.accounts ? 'Sign in with your account, or create one.' : 'Save your details for faster checkout.'}</p>
            <ShopperAuthForms options={options} next={nextUrl} autoFocus />
          </>
        )}
      </div>
    </div>
  );
}
