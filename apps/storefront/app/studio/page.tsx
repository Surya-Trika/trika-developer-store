import type { Metadata } from 'next';
import { REQUIRED_PAGES, type PageType, type SitePurpose } from '@trika/page-schema';
import { templates } from '@trika/templates';
import { stackAvailability } from '../../lib/studio/create-store';
import { createStoreAction } from './actions';
import { SubmitButton } from './submit-button';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Studio | Trika Developer Store' };

const PURPOSES: { id: SitePurpose; label: string; note: string }[] = [
  { id: 'fashion', label: 'Fashion', note: 'Clothing, shoes, accessories' },
  { id: 'electronics', label: 'Electronics', note: 'Coming soon' },
  { id: 'grocery', label: 'Grocery', note: 'Coming soon' },
  { id: 'b2b', label: 'B2B', note: 'Coming soon' },
];

const PAGES: { id: PageType; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'plp', label: 'Product listing' },
  { id: 'pdp', label: 'Product details' },
  { id: 'cart', label: 'Cart' },
  { id: 'search', label: 'Search results' },
  { id: 'content', label: 'About page' },
];

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const stacks = stackAvailability();
  const purposesWithTemplates = new Set(templates.flatMap((t) => t.purposes));
  const hasGemini = Boolean(process.env['GEMINI_API_KEY']);

  return (
    <div className="st">
      <header className="st-top">
        <span className="st-logo">Trika Developer Store</span>
        <span className="st-top__tag">Studio</span>
      </header>

      <section className="st-hero">
        <h1>Launch a store in minutes</h1>
        <p>Pick your bundles, describe your brand, and AI writes the copy and colours. Your store goes live straight away, and you can keep editing it after.</p>
      </section>

      {error && <p className="st-error" role="alert">{error}</p>}

      <form action={createStoreAction} className="st-form">
        <fieldset className="st-step">
          <legend><span>1</span> Your brand</legend>
          <label className="st-field">
            Brand name
            <input name="brandName" required minLength={2} maxLength={40} placeholder="e.g. Kavya Threads" />
          </label>
          <label className="st-field">
            Describe the brand
            <textarea name="description" required minLength={10} maxLength={1000} rows={3}
              placeholder="e.g. Handwoven cotton sarees and kurtas from Bengaluru, made by local weavers. Calm, earthy and premium." />
          </label>
        </fieldset>

        <fieldset className="st-step">
          <legend><span>2</span> What is the site for?</legend>
          <div className="st-cards st-cards--4">
            {PURPOSES.map((p, i) => {
              const enabled = purposesWithTemplates.has(p.id);
              return (
                <label key={p.id} className={`st-card ${enabled ? '' : 'is-disabled'}`}>
                  <input type="radio" name="purpose" value={p.id} defaultChecked={i === 0} disabled={!enabled} required />
                  <strong>{p.label}</strong>
                  <small>{p.note}</small>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="st-step">
          <legend><span>3</span> Commerce platform</legend>
          <div className="st-cards st-cards--3">
            {stacks.map((s) => (
              <label key={s.id} className={`st-card ${s.ready ? '' : 'is-disabled'}`}>
                <input type="radio" name="stack" value={s.id} defaultChecked={s.id === 'mock'} disabled={!s.ready} required />
                <strong>{s.label}</strong>
                <small>{s.ready ? (s.id === 'mock' ? 'Sample products, no keys needed' : 'Connected') : `Add ${s.missing.join(', ')} to connect`}</small>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="st-step">
          <legend><span>4</span> Pages</legend>
          <div className="st-checks">
            {PAGES.map((p) => {
              const required = REQUIRED_PAGES.includes(p.id);
              return (
                <label key={p.id} className="st-check">
                  <input type="checkbox" name="pages" value={p.id} defaultChecked disabled={required} />
                  {required && <input type="hidden" name="pages" value={p.id} />}
                  {p.label}
                  {required && <small>required</small>}
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="st-step">
          <legend><span>5</span> Template bundle</legend>
          <div className="st-cards st-cards--2">
            {templates.map((t, i) => (
              <label key={t.id} className="st-card st-template">
                <input type="radio" name="templateId" value={t.id} defaultChecked={i === 0} required />
                <div
                  className="st-template__preview"
                  style={{ background: t.theme.background, color: t.theme.text, fontFamily: t.theme.font === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif' }}
                >
                  <div className="st-template__bar" style={{ background: t.theme.primary }} />
                  <div className="st-template__hero" style={{ background: t.theme.primary, color: t.theme.background, borderRadius: t.theme.radius }}>
                    Aa
                  </div>
                  <div className="st-template__tiles">
                    {[0, 1, 2].map((n) => (
                      <span key={n} style={{ background: n === 1 ? t.theme.accent : `${t.theme.primary}22`, borderRadius: t.theme.radius }} />
                    ))}
                  </div>
                </div>
                <strong>{t.name}</strong>
                <small>{t.description}</small>
                <small className="st-template__pages">{t.pages.length} pages · {t.pages.find((p) => p.type === 'plp')?.layout} listing</small>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="st-step">
          <legend><span>6</span> AI writer</legend>
          <div className="st-cards st-cards--4">
            <label className="st-card">
              <input type="radio" name="ai" value="auto" defaultChecked />
              <strong>Auto</strong>
              <small>Gemini if a key is set, then a local model</small>
            </label>
            <label className={`st-card ${hasGemini ? '' : 'is-disabled'}`}>
              <input type="radio" name="ai" value="gemini" disabled={!hasGemini} />
              <strong>Gemini</strong>
              <small>{hasGemini ? (process.env['GEMINI_MODEL'] ?? 'gemini-3.8-flash') : 'Add GEMINI_API_KEY to use'}</small>
            </label>
            <label className="st-card">
              <input type="radio" name="ai" value="ollama" />
              <strong>Local model</strong>
              <small>Ollama, {process.env['OLLAMA_MODEL'] ?? 'llama3.2'}</small>
            </label>
            <label className="st-card">
              <input type="radio" name="ai" value="none" />
              <strong>No AI</strong>
              <small>Use the template copy</small>
            </label>
          </div>
        </fieldset>

        <SubmitButton />
      </form>
    </div>
  );
}
