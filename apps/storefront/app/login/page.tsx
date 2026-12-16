import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser, isGoogleOAuthConfigured } from '../../lib/auth';
import { demoGoogleSignInAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sign in | Trika Developer Store' };

function GoogleLogo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getSessionUser();
  if (user) redirect('/studio');

  const { error } = await searchParams;
  const oauthReady = isGoogleOAuthConfigured();

  return (
    <div className="lp-auth">
      <header className="st-top">
        <Link className="st-logo" href="/">Trika Developer Store</Link>
        <Link className="st-top__link" href="/">Back to home</Link>
      </header>

      <main className="lp-auth__main">
        <div className="lp-auth__card">
          <div className="lp-auth__badge">Studio Access</div>
          <h1>Sign in to launch your store</h1>
          <p className="lp-auth__sub">
            Connect with Google to access the Storefront Wizard, AI Design Engine, and Page Builder.
          </p>

          {error && (
            <p className="st-error" role="alert">
              Sign-in could not be completed ({error.replace(/_/g, ' ')}). Please try again.
            </p>
          )}

          {oauthReady ? (
            <a className="lp-google-btn" href="/api/auth/google">
              <GoogleLogo />
              <span>Continue with Google</span>
            </a>
          ) : (
            <form action={demoGoogleSignInAction} className="lp-auth__form">
              <label className="st-field">
                Full name
                <input name="name" type="text" required defaultValue="Alex Rivera" placeholder="Your name" />
              </label>
              <label className="st-field">
                Google email
                <input name="email" type="email" required defaultValue="alex@gmail.com" placeholder="you@gmail.com" />
              </label>
              <button type="submit" className="lp-google-btn">
                <GoogleLogo />
                <span>Continue with Google</span>
              </button>
              <p className="lp-auth__note">
                Local preview sign-in. Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <code>.env.local</code> for live Google OAuth.
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
