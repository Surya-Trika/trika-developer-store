'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { shopperSignInAction, shopperSignOutAction } from './account/actions';

interface Props {
  storeName: string;
  shopper: { name: string; email: string } | null;
}

export function ShopperAuthModal({ storeName, shopper }: Props) {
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
            <h2 className="ts-section__heading">Sign in to {storeName}</h2>
            <p className="ts-muted">Save your details for faster checkout.</p>
            <form action={shopperSignInAction} className="ts-account__form">
              <input type="hidden" name="next" value={nextUrl} />
              <label className="ts-account__field">
                Full name
                <input name="name" type="text" required minLength={2} placeholder="e.g. Priya Nair" autoFocus />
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
    </div>
  );
}
