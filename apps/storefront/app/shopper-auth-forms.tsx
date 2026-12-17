'use client';

import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  shopperRegisterAction,
  shopperRequestCodeAction,
  shopperSignInAction,
  shopperVerifyCodeAction,
  type OtpAuthState,
} from './account/actions';

/** What the browser may know about a store's sign-in: no tokens, no secrets. */
export interface ShopperAuthOptions {
  /** The platform checks email and password (Kibo, demo catalog, VTEX). Otherwise only name and email are saved. */
  accounts: boolean;
  canRegister: boolean;
  canOtp?: boolean;
  canGoogle?: boolean;
}

function GoogleButton() {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a className="ts-google-btn" href="/api/auth/google?from=storefront" target="_top">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
      </svg>
      <span>Continue with Google</span>
    </a>
  );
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
  const [signInMethod, setSignInMethod] = useState<'otp' | 'password'>(options.canOtp ? 'otp' : 'password');
  const [otpResetCount, setOtpResetCount] = useState(0);
  const initialOtp: OtpAuthState = { step: 'request', email: '', token: '', error: null };
  const [reqState, reqAction] = useActionState(shopperRequestCodeAction, initialOtp);
  const [verState, verAction] = useActionState(shopperVerifyCodeAction, initialOtp);
  const activeOtp = verState.token === reqState.token && verState.error ? verState : reqState;
  const showVerifyStep = otpResetCount === 0 && activeOtp.step === 'verify' && Boolean(activeOtp.token);

  if (!options.accounts) {
    if (options.canGoogle) {
      return (
        <div className="ts-account__form">
          {error && <p className="ts-form-error" role="alert">{error}</p>}
          <GoogleButton />
        </div>
      );
    }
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
      {options.canGoogle && (
        <div className="ts-auth-google">
          <GoogleButton />
          <div className="ts-auth-divider"><span>or</span></div>
        </div>
      )}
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
        <>
          {options.canOtp && (
            <div className="ts-auth-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={signInMethod === 'otp'}
                className={signInMethod === 'otp' ? 'is-active' : ''}
                onClick={() => setSignInMethod('otp')}
              >
                Email code
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={signInMethod === 'password'}
                className={signInMethod === 'password' ? 'is-active' : ''}
                onClick={() => setSignInMethod('password')}
              >
                Password
              </button>
            </div>
          )}
          {options.canOtp && signInMethod === 'otp' ? (
            showVerifyStep ? (
              <form action={verAction} className="ts-account__form">
                <input type="hidden" name="next" value={next} />
                <input type="hidden" name="email" value={activeOtp.email} />
                <input type="hidden" name="token" value={activeOtp.token} />
                {activeOtp.error && <p className="ts-form-error" role="alert">{activeOtp.error}</p>}
                <p className="ts-muted">Enter the access code sent to <strong>{activeOtp.email}</strong>.</p>
                <label className="ts-account__field">
                  Access code
                  <input name="code" type="text" inputMode="numeric" required autoComplete="one-time-code" placeholder="6-digit code" autoFocus />
                </label>
                <Submit label="Verify & sign in" busy="Verifying…" />
                <button
                  type="button"
                  className="ts-link-btn"
                  onClick={() => setOtpResetCount((c) => c + 1)}
                >
                  Use a different email
                </button>
              </form>
            ) : (
              <form action={reqAction} className="ts-account__form" onSubmit={() => setOtpResetCount(0)}>
                {reqState.error && <p className="ts-form-error" role="alert">{reqState.error}</p>}
                <label className="ts-account__field">
                  Email address
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    defaultValue={reqState.email}
                    placeholder="you@example.com"
                    autoFocus={autoFocus}
                  />
                </label>
                <Submit label="Send access code" busy="Sending code…" />
              </form>
            )
          ) : (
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
          )}
        </>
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
