'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { isDemoSignInAllowed, LEGACY_USER_COOKIE, type UserSession } from '../../lib/auth';
import { signInUser, signOutUser } from '../../lib/users';

const DemoLoginSchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(60),
  email: z.string().trim().email('Enter a valid email address'),
});

export async function demoGoogleSignInAction(formData: FormData) {
  // Checked here as well as on the page: a server action can be called without the page that shows it.
  if (!isDemoSignInAllowed()) redirect('/login?error=demo_disabled');
  const parsed = DemoLoginSchema.safeParse({
    name: formData.get('name') || 'Developer',
    email: formData.get('email') || 'developer@trika.store',
  });
  if (!parsed.success) {
    redirect('/login?error=invalid_input');
  }

  const session: UserSession = {
    name: parsed.data.name,
    email: parsed.data.email.toLowerCase(),
    provider: 'google-demo',
  };

  let storeCount = 0;
  try {
    ({ storeCount } = await signInUser(session));
  } catch (error) {
    console.error('Sign-in failed:', (error as Error).message);
    redirect('/login?error=oauth_error');
  }
  (await cookies()).delete(LEGACY_USER_COOKIE);
  redirect(storeCount > 0 ? '/studio/stores' : '/studio');
}

export async function signOutAction() {
  await signOutUser().catch((error) => console.error('Sign-out failed:', (error as Error).message));
  (await cookies()).delete(LEGACY_USER_COOKIE);
  redirect('/');
}
