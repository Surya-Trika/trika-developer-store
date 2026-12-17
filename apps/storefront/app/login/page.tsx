import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser, isDemoSignInAllowed, isGoogleOAuthConfigured } from '../../lib/auth';
import { countUserStores, listUsers } from '../../lib/users';
import { BackButton } from '../studio/back-button';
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
  if (user) {
    const storeCount = await countUserStores(user.email).catch(() => 0);
    redirect(storeCount > 0 ? '/studio/stores' : '/studio');
  }

  const { error } = await searchParams;
  const oauthReady = await isGoogleOAuthConfigured();
  // The demo sign-in (and its list of recent users) is for development only: see isDemoSignInAllowed.
  const demoAllowed = !oauthReady && isDemoSignInAllowed();
  const savedUsers = demoAllowed ? await listUsers().catch(() => []) : [];

  return (
    <div className="lp-auth">
      <header className="st-top">
        <BackButton href="/" label="Home" />
        <Link className="st-logo" href="/">Trika Technologies · Developer Store</Link>
      </header>

      <main className="lp-auth__main">
        <div className="lp-auth__card">
          <div className="lp-auth__badge">Continue with Google</div>
          <h1>Sign in to your Studio</h1>
          <p className="lp-auth__sub">
            First-time users go straight to the Store Wizard. Returning users go to their store list with saved selections.
          </p>

          {error && (
            <p className="st-error" role="alert">
              Sign-in could not be completed ({error.replace(/_/g, ' ')}). Please try again.
            </p>
          )}

          {oauthReady ? (
            // A full page load is required: this API route redirects to Google's OAuth page, which <Link> cannot client-navigate to.
            // eslint-disable-next-line @next/next/no-html-link-for-pages
            <a className="lp-google-btn" href="/api/auth/google">
              <GoogleLogo />
              <span>Continue with Google</span>
            </a>
          ) : !demoAllowed ? (
            <p className="lp-auth__note">
              Sign-in is not set up on this server. Add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> to the
              backend settings to enable Google sign-in.
            </p>
          ) : (
            <div className="lp-auth__chooser">
              {savedUsers.length > 0 && (
                <div className="lp-accounts">
                  <p className="lp-accounts__label">Choose a Google account</p>
                  {savedUsers.map((u) => (
                    <form key={u.email} action={demoGoogleSignInAction}>
                      <input type="hidden" name="name" value={u.name} />
                      <input type="hidden" name="email" value={u.email} />
                      <button type="submit" className="lp-account-row">
                        <span className="lp-account-avatar">{u.name.slice(0, 1).toUpperCase()}</span>
                        <span className="lp-account-info">
                          <strong>{u.name}</strong>
                          <small>{u.email}</small>
                        </span>
                        <GoogleLogo />
                      </button>
                    </form>
                  ))}
                </div>
              )}

              <details className="lp-other-account" open={savedUsers.length === 0}>
                <summary>{savedUsers.length > 0 ? 'Use another Google account' : 'Sign in with Google account'}</summary>
                <form action={demoGoogleSignInAction} className="lp-auth__form">
                  <label className="st-field">
                    Full name
                    <input name="name" type="text" required placeholder="e.g. Priya Nair" />
                  </label>
                  <label className="st-field">
                    Google email
                    <input name="email" type="email" required placeholder="e.g. priya@gmail.com" />
                  </label>
                  <button type="submit" className="lp-google-btn">
                    <GoogleLogo />
                    <span>Continue with Google</span>
                  </button>
                </form>
              </details>

              <p className="lp-auth__note">
                Add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in <code>.env.local</code> to enable live Google OAuth 2.0.
              </p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
