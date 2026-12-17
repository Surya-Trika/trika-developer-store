'use client';

import { useActionState, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useFormStatus } from 'react-dom';
import type { StackOption } from '../../lib/studio-types';
import { createStoreAction, type StudioFormState } from './actions';

export interface TemplateCard {
  id: string;
  name: string;
  description: string;
  purposes: string[];
  pageCount: number;
  theme: { primary: string; accent: string; background: string; text: string; font: string; radius: number };
}

interface Props {
  purposes: { id: string; label: string; note: string; enabled: boolean }[];
  stacks: StackOption[];
  templates: TemplateCard[];
  gemini: { ready: boolean; model: string };
  claude: { ready: boolean; model: string };
  ollamaModel: string;
  initialValues?: Record<string, string | string[]>;
}

const SEARCH_BUNDLE_IDS = new Set(['intelligent-search', 'custom-searchspring', 'custom-algolia']);
const LOGIN_BUNDLE_IDS = new Set(['auth-vtex', 'auth-google']);

function handlePackageToggle(e: ChangeEvent<HTMLInputElement>) {
  const input = e.currentTarget;
  if (!input.checked) return;
  const group = SEARCH_BUNDLE_IDS.has(input.value)
    ? SEARCH_BUNDLE_IDS
    : LOGIN_BUNDLE_IDS.has(input.value)
      ? LOGIN_BUNDLE_IDS
      : null;
  if (!group) return;
  const container = input.closest('.st-connect');
  if (!container) return;
  container.querySelectorAll<HTMLInputElement>('input[name="packages"]').forEach((other) => {
    if (other !== input && group.has(other.value)) {
      other.checked = false;
    }
  });
}

const STEPS = [
  { id: 0, title: 'Brand' },
  { id: 1, title: 'Purpose' },
  { id: 2, title: 'Platform' },
  { id: 3, title: 'Pages' },
  { id: 4, title: 'Template' },
  { id: 5, title: 'Layout' },
  { id: 6, title: 'Checkout' },
  { id: 7, title: 'AI Writer' },
] as const;

const REQUIRED = [
  { id: 'home', label: 'Home' },
  { id: 'plp', label: 'Product listing' },
  { id: 'pdp', label: 'Product details' },
  { id: 'cart', label: 'Cart' },
  { id: 'checkout', label: 'Checkout' },
];
const CONTENT = [
  { id: 'about', label: 'About' },
  { id: 'contact', label: 'Contact' },
  { id: 'faq', label: 'FAQ' },
];
const PAYMENTS = [
  { id: 'card', label: 'Card', note: 'Demo, no real charge' },
  { id: 'upi', label: 'UPI', note: 'Demo, no real charge' },
  { id: 'cash-on-delivery', label: 'Cash on delivery', note: 'Pay on arrival' },
];

const COMING_SOON_PLATFORMS = [
  { id: 'shopify', label: 'Shopify', note: 'Storefront API & Checkout' },
  { id: 'commercetools', label: 'commercetools', note: 'Composable Commerce API' },
  { id: 'magento', label: 'Adobe Commerce (Magento)', note: 'GraphQL & Catalog' },
  { id: 'sfcc', label: 'Salesforce Commerce', note: 'SCAPI & B2C Commerce' },
  { id: 'bigcommerce', label: 'BigCommerce', note: 'Headless Storefront API' },
  { id: 'woocommerce', label: 'WooCommerce', note: 'REST & Store API' },
];

/** Integrations under "Custom Integration". Keep in step with CUSTOM_PROVIDERS in backend-core's custom-adapter.ts. */
const CUSTOM_PROVIDERS = [
  { id: 'searchspring', label: 'Searchspring', note: 'Search, merchandising & facets (demo data)', available: true },
  { id: 'rest', label: 'Custom REST API', note: 'Your own /products & /categories endpoints', available: true },
  { id: 'algolia', label: 'Algolia', note: 'Search & discovery', available: false },
  { id: 'constructor', label: 'Constructor', note: 'Product discovery', available: false },
];

/** Custom-integration fields shown only for one provider (toggled in CSS). */
const CUSTOM_FIELD_PROVIDER: Record<string, string> = {
  SEARCHSPRING_SITE_ID: 'searchspring',
  CUSTOM_API_URL: 'rest',
  CUSTOM_API_KEY: 'rest',
  CUSTOM_HEALTH_PATH: 'rest',
};

const PLACEHOLDERS: Record<string, string> = {
  VTEX_ACCOUNT: 'e.g. mystore (optional — defaults to trika)',
  VTEX_ENVIRONMENT: 'vtexcommercestable',
  VTEX_CURRENCY: 'USD',
  VTEX_SALES_CHANNEL: '1',
  KIBO_API_HOST: 't12345-s67890.sandbox.mozu.com',
  KIBO_AUTH_HOST: 'home.mozu.com',
  KIBO_CLIENT_ID: 'Tenant.App.1.0.0.Release',
  KIBO_CURRENCY: 'USD',
  SEARCHSPRING_SITE_ID: 'e.g. abc123 (optional — demo data is used for now)',
  CUSTOM_API_URL: 'https://api.yourstore.com',
  CUSTOM_HEALTH_PATH: '/health (optional, defaults to /health or /products)',
  CUSTOM_CURRENCY: 'USD',
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="st-submit" disabled={pending}>
      {pending ? 'Connecting and generating your store…' : 'Generate my store'}
    </button>
  );
}

export function StudioForm({ purposes, stacks, templates, gemini, claude, ollamaModel, initialValues }: Props) {
  const [state, action] = useActionState<StudioFormState, FormData>(createStoreAction, { error: null, values: {} });
  const hasSaved = Boolean(initialValues && Object.keys(initialValues).length > 0);
  const [step, setStep] = useState(() => {
    if (state.error && /vtex|kibo|platform|package/i.test(state.error)) return 2;
    if (state.error && /template/i.test(state.error)) return 4;
    if (state.error && /brand/i.test(state.error)) return 0;
    if (state.error && /payment/i.test(state.error)) return 6;
    return 0;
  });
  const [maxStep, setMaxStep] = useState(hasSaved ? STEPS.length - 1 : 0);
  const [stepError, setStepError] = useState<string | null>(null);
  const v = Object.keys(state.values).length > 0 ? state.values : (initialValues ?? {});
  const [selectedPurpose, setSelectedPurpose] = useState(() =>
    typeof v['purpose'] === 'string' ? v['purpose'] : 'fashion',
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState(() => {
    const savedId = typeof v['templateId'] === 'string' ? v['templateId'] : 'auto';
    if (savedId === 'auto') return 'auto';
    const initPurpose = typeof v['purpose'] === 'string' ? v['purpose'] : 'fashion';
    const valid = templates.some((t) => t.id === savedId && t.purposes.includes(initPurpose));
    return valid ? savedId : 'auto';
  });
  const [logoUrl, setLogoUrl] = useState(() => (typeof v['logoUrl'] === 'string' ? v['logoUrl'] : ''));
  const matchingTemplates = templates.filter((t) => t.purposes.includes(selectedPurpose));

  function handlePurposeChange(nextPurpose: string) {
    setSelectedPurpose(nextPurpose);
    if (selectedTemplateId !== 'auto') {
      const stillValid = templates.some((t) => t.id === selectedTemplateId && t.purposes.includes(nextPurpose));
      if (!stillValid) setSelectedTemplateId('auto');
    }
  }
  const formRef = useRef<HTMLFormElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    tabRefs.current[step]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [step]);

  function handleLogoFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 150_000) {
      setStepError('Logo image must be under 150 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoUrl(reader.result);
        setStepError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  const one = (key: string, fallback: string) => (typeof v[key] === 'string' ? (v[key] as string) : fallback);
  const many = (key: string, fallback: string[]) => (Array.isArray(v[key]) ? (v[key] as string[]) : fallback);
  // A fresh key after each failed submit re-mounts the form so the echoed values show.
  const formKey = JSON.stringify(state.values);

  function validateStep(current: number): string | null {
    const form = formRef.current;
    if (!form) return null;
    const data = new FormData(form);

    if (current === 0) {
      const brand = String(data.get('brandName') ?? '').trim();
      const desc = String(data.get('description') ?? '').trim();
      if (brand.length < 2) return 'Enter a brand name (at least 2 characters).';
      if (desc.length < 10) return 'Describe your brand in at least 10 characters.';
    }
    if (current === 2) {
      const stackId = String(data.get('stack') ?? '');
      const option = stacks.find((s) => s.id === stackId);
      if (option && option.packages.length > 0 && data.getAll('packages').length === 0) {
        return `Select at least one ${option.label} package.`;
      }
      const missing = (option?.settings ?? []).filter(
        (s) => s.required && !s.fromServer && !String(data.get(`cred.${s.key}`) ?? '').trim(),
      );
      if (missing.length) return `Enter the ${option?.label} ${missing.map((m) => m.label).join(', ')}.`;
      if (stackId === 'custom' && data.get('cred.CUSTOM_PROVIDER') === 'rest' && !String(data.get('cred.CUSTOM_API_URL') ?? '').trim()) {
        return 'Enter the API Base URL for your custom REST API.';
      }
    }
    if (current === 6) {
      const stackId = String(data.get('stack') ?? '');
      const option = stacks.find((s) => s.id === stackId);
      if (option?.checkout === 'built-in' && data.getAll('payments').length === 0) {
        return 'Choose at least one payment method.';
      }
    }
    return null;
  }

  function goNext() {
    const err = validateStep(step);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);
    const next = Math.min(STEPS.length - 1, step + 1);
    setStep(next);
    setMaxStep((prev) => Math.max(prev, next));
  }

  function goBack() {
    setStepError(null);
    setStep((prev) => Math.max(0, prev - 1));
  }

  function jumpTo(target: number) {
    if (target > maxStep) return;
    setStepError(null);
    setStep(target);
  }

  const activeError = stepError ?? state.error;
  const activeTemplate = selectedTemplateId === 'auto' ? null : templates.find((t) => t.id === selectedTemplateId);
  const activePurpose = purposes.find((p) => p.id === selectedPurpose);

  return (
    <form ref={formRef} key={formKey} action={action} className="st-form st-form--wide">
      <div className="st-wizard-shell">
        <aside className="st-wizard-rail" aria-label="Store setup steps">
          <div className="st-wizard-rail__head">
            <span>Setup progress</span>
            <strong>{step + 1} / {STEPS.length}</strong>
          </div>
          <div className="st-progress" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={STEPS.length} aria-label="Wizard progress">
            <div className="st-progress__fill" style={{ width: `${Math.round(((step + 1) / STEPS.length) * 100)}%` }} />
          </div>
          <nav className="st-wizard-nav">
            {STEPS.map((s) => {
              const isCurrent = s.id === step;
              const isDone = s.id < maxStep || (s.id <= maxStep && !isCurrent);
              const isLocked = s.id > maxStep;
              return (
                <button
                  key={s.id}
                  ref={(el) => {
                    tabRefs.current[s.id] = el;
                  }}
                  type="button"
                  disabled={isLocked}
                  onClick={() => jumpTo(s.id)}
                  className={`st-wizard-tab ${isCurrent ? 'is-active' : ''} ${isDone ? 'is-done' : ''}`}
                >
                  <span className="st-wizard-tab__num">{isDone ? '✓' : s.id + 1}</span>
                  <span className="st-wizard-tab__title">{s.title}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="st-wizard-main">
          {hasSaved && (
            <p className="st-notice" role="status">
              Loaded your saved selections from Neon. All wizard steps are unlocked—edit any step or jump straight to AI Writer.
            </p>
          )}
          {activeError && <p className="st-error" role="alert">{activeError}</p>}

      <fieldset className={`st-step ${step === 0 ? '' : 'is-hidden'}`}>
        <legend><span>1</span> Your brand</legend>
        <div className="st-brand-grid">
          <label className="st-field">
            Company / brand name
            <input name="brandName" required minLength={2} maxLength={40} defaultValue={one('brandName', '')} placeholder="e.g. Kavya Threads" />
          </label>
          <label className="st-field">
            <span>Logo wordmark <small>(optional)</small></span>
            <input name="logo" maxLength={40} defaultValue={one('logo', '')} placeholder="Defaults to brand name" />
          </label>
        </div>
        <div className="st-field">
          <span>Brand logo image <small>(optional — paste URL or upload)</small></span>
          <div className="st-logo-row">
            <input
              name="logoUrl"
              type="text"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://... or upload an image"
            />
            <label className="st-upload-btn">
              Upload logo
              <input type="file" accept="image/*" onChange={handleLogoFile} hidden />
            </label>
            {logoUrl && (
              <div className="st-logo-preview">
                <img src={logoUrl} alt="Logo preview" />
                <button type="button" onClick={() => setLogoUrl('')} aria-label="Remove logo">×</button>
              </div>
            )}
          </div>
        </div>
        <label className="st-field">
          Describe the brand
          <textarea name="description" required minLength={10} maxLength={1000} rows={3} defaultValue={one('description', '')}
            placeholder="e.g. Handwoven cotton sarees and kurtas from Bengaluru, made by local weavers. Calm, earthy and premium." />
        </label>
        <div className="st-wizard-actions">
          <span />
          <button type="button" className="st-submit" onClick={goNext}>Next: Site purpose →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 1 ? '' : 'is-hidden'}`}>
        <legend><span>2</span> What is the site for?</legend>
        <div className="st-cards st-cards--5">
          {purposes.map((p) => (
            <label key={p.id} className={`st-card ${p.enabled ? '' : 'is-disabled'}`}>
              <input
                type="radio"
                name="purpose"
                value={p.id}
                defaultChecked={one('purpose', 'fashion') === p.id}
                disabled={!p.enabled}
                required
                onChange={() => handlePurposeChange(p.id)}
              />
              <strong>{p.label}</strong>
              <small>{p.note}</small>
            </label>
          ))}
        </div>
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <button type="button" className="st-submit" onClick={goNext}>Next: Platform →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 2 ? '' : 'is-hidden'}`}>
        <legend><span>3</span> Commerce platform</legend>
        <div className="st-cards st-cards--3">
          {stacks.map((s) => (
            <label key={s.id} className="st-card">
              <input type="radio" name="stack" value={s.id} defaultChecked={one('stack', 'mock') === s.id} required />
              <strong>{s.label}</strong>
              <small>
                {s.id === 'mock'
                  ? 'Sample products, nothing to connect'
                  : s.id === 'custom'
                    ? 'Searchspring or your own REST API'
                    : `Connect your ${s.label} account`}
              </small>
            </label>
          ))}
          {COMING_SOON_PLATFORMS.map((p) => (
            <label key={p.id} className="st-card is-disabled" aria-disabled="true">
              <input type="radio" name="stack" value={p.id} disabled />
              <span className="st-coming-soon">Coming soon</span>
              <strong>{p.label}</strong>
              <small>{p.note}</small>
            </label>
          ))}
        </div>
        {stacks.filter((s) => s.packages.length > 0).map((s) => {
          const defaultPkgs = s.packages.filter((p) => p.defaultSelected).map((p) => p.id);
          const selectedPkgs = many('packages', defaultPkgs);
          return (
            <div key={s.id} className={`st-connect st-connect--${s.id}`}>
              <p className="st-connect__title">{s.label} DDD packages &amp; modules</p>
              <div className="st-checks">
                {s.packages
                  .filter((pkg) => !pkg.id.startsWith('custom-') && !pkg.id.startsWith('auth-'))
                  .map((pkg) => (
                    <label key={pkg.id} className="st-check">
                      <input
                        type="checkbox"
                        name="packages"
                        value={pkg.id}
                        defaultChecked={selectedPkgs.includes(pkg.id)}
                        onChange={handlePackageToggle}
                      />
                      <span>
                        <strong>{pkg.label}</strong> <small>{pkg.note}</small>
                      </span>
                    </label>
                  ))}
              </div>
              {s.packages.some((pkg) => pkg.id.startsWith('custom-')) && (
                <>
                  <p className="st-connect__title">Custom integrations <small>(optional)</small></p>
                  <div className="st-checks">
                    {s.packages
                      .filter((pkg) => pkg.id.startsWith('custom-'))
                      .map((pkg) => (
                        <label key={pkg.id} className="st-check">
                          <input
                            type="checkbox"
                            name="packages"
                            value={pkg.id}
                            defaultChecked={selectedPkgs.includes(pkg.id)}
                            onChange={handlePackageToggle}
                          />
                          <span>
                            <strong>{pkg.label}</strong> <small>{pkg.note}</small>
                          </span>
                        </label>
                      ))}
                  </div>
                </>
              )}
              {s.packages.some((pkg) => pkg.id.startsWith('auth-')) && (
                <>
                  <p className="st-connect__title">Storefront login options</p>
                  <div className="st-checks">
                    {s.packages
                      .filter((pkg) => pkg.id.startsWith('auth-'))
                      .map((pkg) => (
                        <label key={pkg.id} className="st-check">
                          <input
                            type="checkbox"
                            name="packages"
                            value={pkg.id}
                            defaultChecked={selectedPkgs.includes(pkg.id)}
                            onChange={handlePackageToggle}
                          />
                          <span>
                            <strong>{pkg.label}</strong> <small>{pkg.note}</small>
                          </span>
                        </label>
                      ))}
                  </div>
                </>
              )}
              <p className="st-connect__title">Connect {s.label}</p>
              {s.id === 'custom' && (
                <div className="st-cards st-cards--3 st-provider-cards" role="radiogroup" aria-label="Integration">
                  {CUSTOM_PROVIDERS.map((p) => (
                    <label key={p.id} className={`st-card ${p.available ? '' : 'is-disabled'}`} aria-disabled={!p.available}>
                      <input
                        type="radio"
                        name="cred.CUSTOM_PROVIDER"
                        value={p.id}
                        disabled={!p.available}
                        defaultChecked={one('cred.CUSTOM_PROVIDER', 'searchspring') === p.id}
                      />
                      {!p.available && <span className="st-coming-soon">Coming soon</span>}
                      <strong>{p.label}</strong>
                      <small>{p.note}</small>
                    </label>
                  ))}
                </div>
              )}
              <div className="st-connect__grid">
                {s.settings
                  .filter((f) =>
                    s.id === 'vtex'
                      ? f.key === 'VTEX_ACCOUNT'
                      : f.key !== 'CUSTOM_PROVIDER' && f.key !== 'VTEX_AUTH_COOKIE',
                  )
                  .map((f) => (
                  <label key={f.key} className={`st-field ${CUSTOM_FIELD_PROVIDER[f.key] ? `st-field--${CUSTOM_FIELD_PROVIDER[f.key]}` : ''}`}>
                    <span>
                      {f.label}
                      {!f.required && <small> (optional)</small>}
                      {f.fromServer && <small> · set on the server, leave empty to use it</small>}
                    </span>
                    <input
                      name={`cred.${f.key}`}
                      type={f.secret ? 'password' : 'text'}
                      autoComplete="off"
                      defaultValue={f.secret ? '' : one(`cred.${f.key}`, '')}
                      placeholder={f.secret ? '••••••••' : (PLACEHOLDERS[f.key] ?? '')}
                    />
                  </label>
                ))}
              </div>
              <p className="st-connect__note">
                We test the connection before creating the store. Settings are saved encrypted for this store only, and selected modules are scaffolded into your DDD code export.
              </p>
            </div>
          );
        })}
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <button type="button" className="st-submit" onClick={goNext}>Next: Pages →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 3 ? '' : 'is-hidden'}`}>
        <legend><span>4</span> Pages</legend>
        <div className="st-checks">
          {REQUIRED.map((p) => (
            <label key={p.id} className="st-check">
              <input type="checkbox" checked disabled readOnly />
              <input type="hidden" name="pages" value={p.id} />
              {p.label} <small>required</small>
            </label>
          ))}
          <label className="st-check">
            <input type="checkbox" name="pages" value="search" defaultChecked={many('pages', ['search']).includes('search')} />
            <span>Search results <small>includes live search dropdown</small></span>
          </label>
          {CONTENT.map((p) => (
            <label key={p.id} className="st-check">
              <input type="checkbox" name="contentPages" value={p.id} defaultChecked={many('contentPages', ['about', 'contact', 'faq']).includes(p.id)} />
              {p.label}
            </label>
          ))}
        </div>
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <button type="button" className="st-submit" onClick={goNext}>Next: Template →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 4 ? '' : 'is-hidden'}`}>
        <legend><span>5</span> Template</legend>
        <div className="st-cards st-cards--3">
          <label className="st-card st-template">
            <input
              type="radio"
              name="templateId"
              value="auto"
              checked={selectedTemplateId === 'auto'}
              onChange={() => setSelectedTemplateId('auto')}
              required
            />
            <div className="st-template__preview" style={{ background: '#0f172a', color: '#f8fafc', fontFamily: 'system-ui, sans-serif' }}>
              <div className="st-template__bar" style={{ background: '#38bdf8' }} />
              <div className="st-template__hero" style={{ background: '#1e293b', color: '#f8fafc', borderRadius: 8 }}>AI</div>
              <div className="st-template__tiles">
                {[0, 1, 2].map((n) => (
                  <span key={n} style={{ background: n === 1 ? '#38bdf8' : '#334155', borderRadius: 6 }} />
                ))}
              </div>
            </div>
            <strong>AI Design Engine</strong>
            <small>Picks the best template &amp; UI style using dribbble.com/tags/ui inspiration</small>
          </label>
          {matchingTemplates.map((t) => (
            <label key={t.id} className="st-card st-template">
              <input
                type="radio"
                name="templateId"
                value={t.id}
                checked={selectedTemplateId === t.id}
                onChange={() => setSelectedTemplateId(t.id)}
                required
              />
              <div className="st-template__preview" style={{ background: t.theme.background, color: t.theme.text, fontFamily: t.theme.font === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif' }}>
                <div className="st-template__bar" style={{ background: t.theme.primary }} />
                <div className="st-template__hero" style={{ background: t.theme.primary, color: t.theme.background, borderRadius: t.theme.radius }}>Aa</div>
                <div className="st-template__tiles">
                  {[0, 1, 2].map((n) => (
                    <span key={n} style={{ background: n === 1 ? t.theme.accent : `${t.theme.primary}22`, borderRadius: t.theme.radius }} />
                  ))}
                </div>
              </div>
              <div className="st-template__meta">
                <span className="st-swatch" style={{ background: t.theme.primary }} title={`Primary ${t.theme.primary}`} />
                <span className="st-swatch" style={{ background: t.theme.accent }} title={`Accent ${t.theme.accent}`} />
                <span className="st-meta-pill">{t.theme.font}</span>
                <span className="st-meta-pill">{t.pageCount} pages</span>
              </div>
              <strong>{t.name}</strong>
              <small>{t.description}</small>
            </label>
          ))}
        </div>
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <button type="button" className="st-submit" onClick={goNext}>Next: Layout →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 5 ? '' : 'is-hidden'}`}>
        <legend><span>6</span> Product listing layout</legend>
        <div className="st-cards st-cards--2">
          <label className="st-card">
            <input type="radio" name="plpLayout" value="sidebar" defaultChecked={one('plpLayout', 'sidebar') === 'sidebar'} />
            <strong>Filters in a sidebar</strong>
            <small>Filters on the left, products on the right</small>
          </label>
          <label className="st-card">
            <input type="radio" name="plpLayout" value="full-width" defaultChecked={one('plpLayout', 'sidebar') === 'full-width'} />
            <strong>Full width</strong>
            <small>No sidebar, sorting above the products</small>
          </label>
        </div>
        <div className="st-inline">
          <span>Products per row</span>
          {[2, 3, 4].map((n) => (
            <label key={n} className="st-check">
              <input type="radio" name="columns" value={n} defaultChecked={one('columns', '3') === String(n)} /> {n}
            </label>
          ))}
        </div>
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <button type="button" className="st-submit" onClick={goNext}>Next: Checkout →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 6 ? '' : 'is-hidden'}`}>
        <legend><span>7</span> Checkout, payments and orders</legend>
        {stacks.map((s) => (
          <div key={s.id} className={`st-checkout-info st-checkout-info--${s.id}`}>
            {s.checkout === 'built-in' && (
              <>
                <p>Built-in checkout. Orders go to the built-in order system (OMS), which you can see in the Studio.</p>
                <div className="st-checks">
                  {PAYMENTS.map((p) => (
                    <label key={p.id} className="st-check">
                      <input type="checkbox" name="payments" value={p.id} defaultChecked={many('payments', ['card', 'upi', 'cash-on-delivery']).includes(p.id)} />
                      {p.label} <small>{p.note}</small>
                    </label>
                  ))}
                </div>
              </>
            )}
            {s.checkout === 'hosted' && (
              <p>Shoppers check out on {s.label}&apos;s own checkout. Payments are the ones set up in your {s.label} admin, and orders go to the {s.label} OMS.</p>
            )}
            {s.checkout === 'not-yet' && (
              <p>Catalog, search and cart work with {s.label}. Checkout through the {s.label} order API comes in the next release; orders will go to the {s.label} OMS.</p>
            )}
          </div>
        ))}
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <button type="button" className="st-submit" onClick={goNext}>Next: AI writer →</button>
        </div>
      </fieldset>

      <fieldset className={`st-step ${step === 7 ? '' : 'is-hidden'}`}>
        <legend><span>8</span> AI writer</legend>
        <div className="st-cards st-cards--5">
          <label className="st-card">
            <input type="radio" name="ai" value="auto" defaultChecked={one('ai', 'auto') === 'auto'} />
            <strong>Auto</strong>
            <small>Uses available AI, then local model</small>
          </label>
          <label className="st-card">
            <input type="radio" name="ai" value="ollama" defaultChecked={one('ai', 'auto') === 'ollama'} />
            <strong>Local model</strong>
            <small>Ollama, {ollamaModel}</small>
          </label>
          <label className="st-card">
            <input type="radio" name="ai" value="none" defaultChecked={one('ai', 'auto') === 'none'} />
            <strong>No AI</strong>
            <small>Use the template copy</small>
          </label>
          <label className="st-card is-disabled">
            <input type="radio" name="ai" value="gemini" disabled />
            <strong>Gemini</strong>
            <small>Coming soon</small>
          </label>
          <label className="st-card is-disabled">
            <input type="radio" name="ai" value="claude" disabled />
            <strong>Claude</strong>
            <small>Coming soon</small>
          </label>
        </div>
        <div className="st-wizard-actions">
          <button type="button" className="st-secondary" onClick={goBack}>← Back</button>
          <SubmitButton />
        </div>
      </fieldset>
        </div>

        <aside className="st-wizard-summary" aria-label="Store blueprint summary">
          <div className="st-summary-card">
            <span className="st-badge">Live Blueprint</span>
            <h3>Store configuration</h3>
            <dl className="st-summary-list">
              <div>
                <dt>Category</dt>
                <dd>{activePurpose?.label ?? selectedPurpose}</dd>
              </div>
              <div>
                <dt>Design template</dt>
                <dd>{activeTemplate ? activeTemplate.name : 'AI Design Engine'}</dd>
              </div>
              <div>
                <dt>Current step</dt>
                <dd>{STEPS[step]?.title} ({step + 1}/{STEPS.length})</dd>
              </div>
            </dl>
            {activeTemplate && (
              <div className="st-summary-theme">
                <span className="st-swatch" style={{ background: activeTemplate.theme.primary }} title="Primary" />
                <span className="st-swatch" style={{ background: activeTemplate.theme.accent }} title="Accent" />
                <span className="st-swatch" style={{ background: activeTemplate.theme.background }} title="Background" />
                <small>{activeTemplate.theme.font} · {activeTemplate.pageCount} pages</small>
              </div>
            )}
            <ul className="st-summary-perks">
              <li>DDD Next.js codebase export</li>
              <li>Live draft &amp; version history</li>
              <li>AI page &amp; section assistant</li>
              <li>VTEX, Searchspring &amp; Google OAuth</li>
            </ul>
          </div>
        </aside>
      </div>
    </form>
  );
}
