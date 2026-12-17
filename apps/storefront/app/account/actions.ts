'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { AccountExistsError, InvalidCredentialsError, type ShopperAuth } from '@trika/commerce-sdk';
import { LEGACY_SHOPPER_COOKIE } from '../../lib/auth';
import { currentStore } from '../../lib/request';
import { signOutShopper } from '../../lib/shopper-auth';
import { startShopperSession, type ShopperSession } from '../../lib/shopper-session';
import { adapterFor } from '../../lib/stores';

/** Same-site paths only: "next" comes from the form. */
const safeNext = (value: FormDataEntryValue | null, fallback = '/account') => {
  const next = String(value ?? '').trim();
  return next.startsWith('/') && !next.startsWith('//') ? next : fallback;
};

/** Back to the account page with a message; keeps the mode (sign in / register) and where to go next. */
function fail(message: string, mode: 'signin' | 'register', next: string): never {
  redirect(`/account?${new URLSearchParams({ error: message, mode, next })}`);
}

/** Starts the session; a server without its session key shows the shopper a message instead of an error page. */
async function begin(storeId: string, details: Omit<ShopperSession, 'storeId' | 'expiresAt'>, mode: 'signin' | 'register', next: string) {
  try {
    await startShopperSession(storeId, details);
  } catch (error) {
    console.error('Could not start the shopper session', error);
    fail('Sign-in is not set up on this server yet. Please try again later.', mode, next);
  }
}

const displayName = (auth: ShopperAuth) => [auth.firstName, auth.lastName].filter(Boolean).join(' ') || auth.email.split('@')[0] || 'Shopper';

async function storeAndAdapter() {
  const store = await currentStore();
  if (!store) redirect('/');
  return { store, adapter: await adapterFor(store) };
}

const SignInSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
  password: z.string().min(1, 'Enter your password').max(200),
});

const RegisterSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name').max(60),
  lastName: z.string().trim().min(1, 'Enter your last name').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
  password: z
    .string()
    .min(8, 'Use at least 8 characters for the password')
    .max(200)
    .regex(/[a-z]/i, 'The password needs a letter')
    .regex(/\d/, 'The password needs a number'),
});

const GuestSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(60),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
});

/**
 * Sign in. Stores whose platform has customer accounts (Kibo, the demo catalog)
 * check the email and password with the platform. Others (VTEX) only save the
 * shopper's name and email for checkout, as before.
 */
export async function shopperSignInAction(formData: FormData) {
  const next = safeNext(formData.get('next'));
  const { store, adapter } = await storeAndAdapter();

  if (!adapter.signIn) {
    const guest = GuestSchema.safeParse({ name: formData.get('name'), email: formData.get('email') });
    if (!guest.success) fail(guest.error.issues[0]?.message ?? 'Check the form', 'signin', next);
    await begin(store.id, { kind: 'guest', name: guest.data.name, email: guest.data.email }, 'signin', next);
    redirect(next);
  }

  const parsed = SignInSchema.safeParse({ email: formData.get('email'), password: formData.get('password') });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Check the form', 'signin', next);
  let auth: ShopperAuth;
  try {
    auth = await adapter.signIn(parsed.data.email, parsed.data.password);
  } catch (error) {
    if (!(error instanceof InvalidCredentialsError)) console.error(`Shopper sign-in failed for store ${store.id}`, error);
    fail(error instanceof InvalidCredentialsError ? error.message : 'Sign-in is not available right now. Please try again.', 'signin', next);
  }
  await begin(store.id, { kind: 'account', name: displayName(auth), email: auth.email, auth }, 'signin', next);
  redirect(next);
}

/** Creates a customer account on the store's platform and signs the shopper in. */
export async function shopperRegisterAction(formData: FormData) {
  const next = safeNext(formData.get('next'));
  const { store, adapter } = await storeAndAdapter();
  if (!adapter.register) fail('Creating an account is not available for this store', 'signin', next);

  const parsed = RegisterSchema.safeParse({
    firstName: formData.get('firstName'),
    lastName: formData.get('lastName'),
    email: formData.get('email'),
    password: formData.get('password'),
  });
  if (!parsed.success) fail(parsed.error.issues[0]?.message ?? 'Check the form', 'register', next);
  let auth: ShopperAuth;
  try {
    auth = await adapter.register(parsed.data);
  } catch (error) {
    if (error instanceof AccountExistsError) fail(error.message, 'signin', next);
    console.error(`Shopper registration failed for store ${store.id}`, error);
    fail((error as Error).message.slice(0, 200) || 'The account could not be created', 'register', next);
  }
  await begin(store.id, { kind: 'account', name: displayName(auth), email: auth.email, auth }, 'register', next);
  redirect(next);
}

/** Signs out: revokes the platform session (Kibo refresh token), then clears the cookie. */
export async function shopperSignOutAction(formData?: FormData) {
  const next = safeNext(formData?.get('next') ?? null);
  const store = await currentStore();
  if (store) await signOutShopper(store);
  (await cookies()).delete(LEGACY_SHOPPER_COOKIE);
  redirect(next);
}

export interface OtpAuthState {
  step: 'request' | 'verify';
  email: string;
  token: string;
  error: string | null;
}

const EmailOnlySchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
});

const VerifyCodeSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
  code: z.string().trim().min(4, 'Enter the access code from your email').max(32),
  token: z.string().min(1),
});

/** Sends a one-time access code (VTEX ID Access Key) to the shopper's email. */
export async function shopperRequestCodeAction(_prev: OtpAuthState, formData: FormData): Promise<OtpAuthState> {
  const { adapter } = await storeAndAdapter();
  const parsed = EmailOnlySchema.safeParse({ email: formData.get('email') });
  if (!parsed.success) {
    return { step: 'request', email: String(formData.get('email') ?? ''), token: '', error: parsed.error.issues[0]?.message ?? 'Enter a valid email address' };
  }
  if (!adapter.requestSignInCode) {
    return { step: 'request', email: parsed.data.email, token: '', error: 'Email access code sign-in is not available for this store' };
  }
  try {
    const { token } = await adapter.requestSignInCode(parsed.data.email);
    return { step: 'verify', email: parsed.data.email, token, error: null };
  } catch (error) {
    return {
      step: 'request',
      email: parsed.data.email,
      token: '',
      error: (error as Error).message.slice(0, 160) || 'Could not send access code. Please try again.',
    };
  }
}

/** Verifies the one-time access code and signs the shopper in. */
export async function shopperVerifyCodeAction(_prev: OtpAuthState, formData: FormData): Promise<OtpAuthState> {
  const next = safeNext(formData.get('next'));
  const { store, adapter } = await storeAndAdapter();
  const parsed = VerifyCodeSchema.safeParse({
    email: formData.get('email'),
    code: formData.get('code'),
    token: formData.get('token'),
  });
  const email = String(formData.get('email') ?? '');
  const token = String(formData.get('token') ?? '');
  if (!parsed.success) {
    return { step: 'verify', email, token, error: parsed.error.issues[0]?.message ?? 'Check the access code' };
  }
  if (!adapter.verifySignInCode) {
    return { step: 'verify', email: parsed.data.email, token, error: 'Email access code sign-in is not available for this store' };
  }
  let auth: ShopperAuth;
  try {
    auth = await adapter.verifySignInCode(parsed.data.email, parsed.data.code, parsed.data.token);
  } catch (error) {
    const message = error instanceof InvalidCredentialsError ? 'Invalid or expired access code' : 'Could not verify the access code right now.';
    return { step: 'verify', email: parsed.data.email, token, error: message };
  }
  await begin(store.id, { kind: 'account', name: displayName(auth), email: auth.email, auth }, 'signin', next);
  redirect(next);
}
