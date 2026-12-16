'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { SESSION_COOKIE, type UserSession } from '../../lib/auth';

const DemoLoginSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(60),
  email: z.string().trim().email('Enter a valid email address'),
});

export async function demoGoogleSignInAction(formData: FormData) {
  const parsed = DemoLoginSchema.safeParse({
    name: formData.get('name') || 'Developer',
    email: formData.get('email') || 'developer@trika.store',
  });
  if (!parsed.success) {
    redirect('/login?error=invalid_input');
  }

  const session: UserSession = {
    name: parsed.data.name,
    email: parsed.data.email,
    provider: 'google-demo',
  };

  (await cookies()).set(SESSION_COOKIE, JSON.stringify(session), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
  redirect('/studio');
}

export async function signOutAction() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect('/');
}
