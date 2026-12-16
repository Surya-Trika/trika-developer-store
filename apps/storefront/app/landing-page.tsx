import Link from 'next/link';
import type { UserSession } from '../lib/auth';
import { LandingShowcase } from './landing-showcase';

interface Props {
  user: UserSession | null;
  storeCount: number;
}

export function LandingPage({ user, storeCount }: Props) {
  return (
    <div className="lp">
      <div className="lp-aura" aria-hidden="true">
        <span className="lp-aura__orb lp-aura__orb--one" />
        <span className="lp-aura__orb lp-aura__orb--two" />
        <span className="lp-aura__orb lp-aura__orb--three" />
      </div>

      <header className="lp-nav">
        <div className="lp-nav__inner">
          <Link href="/" className="lp-brand">
            <span className="lp-brand__mark">T</span>
            <span>Trika Technologies · Developer Store</span>
          </Link>
          <nav className="lp-nav__links">
            <a href="#features">Features</a>
            <a href="#workflow">How it works</a>
            <a href="#demos">Live demos</a>
            {user ? (
              <>
                <Link href="/studio/stores">Your stores ({storeCount})</Link>
                <Link href="/studio" className="lp-btn lp-btn--sm">Open Wizard</Link>
              </>
            ) : (
              <Link href="/login" className="lp-btn lp-btn--sm">Login</Link>
            )}
          </nav>
        </div>
      </header>

      <section className="lp-hero">
        <div className="lp-hero__badge">Trika Technologies · AI-Powered Composable Commerce</div>
        <h1>Launch a production storefront in minutes, on any commerce stack.</h1>
        <p className="lp-hero__lead">
          Trika Technologies Developer Store lets you connect VTEX, Kibo, or our built-in catalog. Our guided Studio
          wizard and AI Design Engine craft your brand copy, colour system, and pages — ready to edit
          live and publish instantly.
        </p>
        <div className="lp-hero__actions">
          {user ? (
            <>
              <Link href="/studio" className="lp-btn">Launch Store Wizard →</Link>
              <Link href="/studio/stores" className="lp-btn lp-btn--ghost">Your stores ({storeCount})</Link>
            </>
          ) : (
            <>
              <Link href="/login" className="lp-btn">Get started with Google →</Link>
              <a href="#demos" className="lp-btn lp-btn--ghost">Explore live demos</a>
            </>
          )}
        </div>

        <LandingShowcase />
      </section>

      <section id="features" className="lp-section">
        <div className="lp-section__head">
          <h2>Built for commerce teams &amp; developers</h2>
          <p>One storefront engine that adapts to your platform, brand, and layout choices without rebuilding.</p>
        </div>
        <div className="lp-grid">
          <article className="lp-card">
            <span className="lp-card__icon">01</span>
            <h3>Any Commerce Platform</h3>
            <p>Swap seamlessly between Trika Technologies, VTEX, and Kibo Commerce with encrypted per-store credentials.</p>
          </article>
          <article className="lp-card">
            <span className="lp-card__icon">02</span>
            <h3>AI Design Engine</h3>
            <p>Powered by Gemini or local Ollama models with Dribbble UI design patterns and WCAG contrast checks.</p>
          </article>
          <article className="lp-card">
            <span className="lp-card__icon">03</span>
            <h3>Guided Store Wizard</h3>
            <p>Step-by-step setup for brand identity, site purpose, pages, listing layout, and checkout options.</p>
          </article>
          <article className="lp-card">
            <span className="lp-card__icon">04</span>
            <h3>Visual Page Builder</h3>
            <p>Reorder sections, bind catalog collections, preview drafts, and publish or roll back versions anytime.</p>
          </article>
        </div>
      </section>

      <section id="workflow" className="lp-section lp-section--alt">
        <div className="lp-section__head">
          <h2>From idea to live store in 3 steps</h2>
        </div>
        <div className="lp-steps">
          <div className="lp-step">
            <strong>1. Sign in with Google</strong>
            <p>Authenticate once to access your Studio workspace and saved storefronts.</p>
          </div>
          <div className="lp-step">
            <strong>2. Complete the Store Wizard</strong>
            <p>Enter your company details, site purpose, platform, pages, and let AI pick the best template.</p>
          </div>
          <div className="lp-step">
            <strong>3. Customize &amp; Publish</strong>
            <p>Fine-tune sections in the Page Builder and publish new versions with zero downtime.</p>
          </div>
        </div>
      </section>

      <section id="demos" className="lp-section">
        <div className="lp-section__head">
          <h2>Explore live demo storefronts</h2>
          <p>Preview how the same storefront engine renders different templates and commerce backends.</p>
        </div>
        <div className="lp-grid">
          <Link href="/?store=atelier-demo" prefetch={false} className="lp-demo">
            <strong>Atelier Demo</strong>
            <span>Mock Catalog · Editorial serif · Sidebar filters</span>
          </Link>
          <Link href="/?store=street-demo" prefetch={false} className="lp-demo">
            <strong>Street Demo</strong>
            <span>Mock Catalog · Bold sans · Full-width grid</span>
          </Link>
          <Link href="/?store=vtex-demo" prefetch={false} className="lp-demo">
            <strong>VTEX Demo</strong>
            <span>VTEX Adapter · Street template · Hosted checkout</span>
          </Link>
          <Link href="/?store=kibo-demo" prefetch={false} className="lp-demo">
            <strong>Kibo Demo</strong>
            <span>Kibo Adapter · Atelier template · Catalog &amp; cart</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
