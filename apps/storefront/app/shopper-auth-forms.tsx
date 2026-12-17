'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { shopperRegisterAction, shopperSignInAction } from './account/actions';

/** What the browser may know about a store's sign-in: no tokens, no secrets. */
export interface ShopperAuthOptions {
  /** The platform checks email and password (Kibo, demo catalog). Otherwise only name and email are saved. */
  accounts: boolean;
  canRegister: boolean;
}

function Submit({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="ts-button" disabled={pending}>
      {pending ? busy : label}
    </button>
  );
}

/** Sign-in and create-account forms, shared by the header modal and the account page. */
export function ShopperAuthForms({
  options,
  next,
  error,
  initialMode = 'signin',
  autoFocus = false,
}: {
  options: ShopperAuthOptions;
  next: string;
  error?: string;
  initialMode?: 'signin' | 'register';
  autoFocus?: boolean;
}) {
  const [mode, setMode] = useState<'signin' | 'register'>(options.canRegister ? initialMode : 'signin');

  if (!options.accounts) {
    return (
      <form action={shopperSignInAction} className="ts-account__form">
        <input type="hidden" name="next" value={next} />
        {error && <p className="ts-form-error" role="alert">{error}</p>}
        <label className="ts-account__field">
          Full name
          <input name="name" type="text" required minLength={2} autoComplete="name" placeholder="e.g. Priya Nair" autoFocus={autoFocus} />
        </label>
        <label className="ts-account__field">
          Email address
          <input name="email" type="email" required autoComplete="email" placeholder="e.g. priya@example.com" />
        </label>
        <Submit label="Save my details" busy="Saving…" />
      </form>
    );
  }

  return (
    <>
      {options.canRegister && (
        <div className="ts-auth-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'is-active' : ''} onClick={() => setMode('signin')}>
            Sign in
          </button>
          <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'is-active' : ''} onClick={() => setMode('register')}>
            Create account
          </button>
        </div>
      )}
      {error && <p className="ts-form-error" role="alert">{error}</p>}
      {mode === 'signin' ? (
        <form action={shopperSignInAction} className="ts-account__form">
          <input type="hidden" name="next" value={next} />
          <label className="ts-account__field">
            Email address
            <input name="email" type="email" required autoComplete="username" placeholder="you@example.com" autoFocus={autoFocus} />
          </label>
          <label className="ts-account__field">
            Password
            <input name="password" type="password" required autoComplete="current-password" />
          </label>
          <Submit label="Sign in" busy="Signing in…" />
        </form>
      ) : (
        <form action={shopperRegisterAction} className="ts-account__form">
          <input type="hidden" name="next" value={next} />
          <div className="ts-account__row">
            <label className="ts-account__field">
              First name
              <input name="firstName" type="text" required autoComplete="given-name" autoFocus={autoFocus} />
            </label>
            <label className="ts-account__field">
              Last name
              <input name="lastName" type="text" required autoComplete="family-name" />
            </label>
          </div>
          <label className="ts-account__field">
            Email address
            <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" />
          </label>
          <label className="ts-account__field">
            Password
            <input name="password" type="password" required minLength={8} autoComplete="new-password" aria-describedby="pw-hint" />
            <small id="pw-hint" className="ts-muted">At least 8 characters, with a letter and a number.</small>
          </label>
          <Submit label="Create account" busy="Creating your account…" />
        </form>
      )}
    </>
  );
}
