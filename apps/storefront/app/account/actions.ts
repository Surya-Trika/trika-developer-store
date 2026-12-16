'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SHOPPER_COOKIE } from '../../lib/auth';

export async function shopperSignInAction(formData: FormData) {
  const name = String(formData.get('name') ?? '').trim().slice(0, 60);
  const email = String(formData.get('email') ?? '').trim().toLowerCase().slice(0, 120);
  const next = String(formData.get('next') ?? '').trim();
  if (name.length < 2 || !email.includes('@')) {
    redirect('/account?error=Please+enter+a+valid+name+and+email');
  }

  (await cookies()).set(SHOPPER_COOKIE, JSON.stringify({ name, email }), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });

  const target = next.startsWith('/') && !next.startsWith('//') ? next : '/account';
  redirect(target);
}

export async function shopperSignOutAction(formData?: FormData) {
  (await cookies()).delete(SHOPPER_COOKIE);
  const next = String(formData?.get('next') ?? '').trim();
  const target = next.startsWith('/') && !next.startsWith('//') ? next : '/account';
  redirect(target);
}
