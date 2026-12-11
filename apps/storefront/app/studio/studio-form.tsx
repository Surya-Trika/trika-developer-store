'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { StackOption } from '../../lib/studio/create-store';
import { createStoreAction, type StudioFormState } from './actions';

export interface TemplateCard {
  id: string;
  name: string;
  description: string;
  pageCount: number;
  theme: { primary: string; accent: string; background: string; text: string; font: string; radius: number };
}

interface Props {
  purposes: { id: string; label: string; note: string; enabled: boolean }[];
  stacks: StackOption[];
  templates: TemplateCard[];
  gemini: { ready: boolean; model: string };
  ollamaModel: string;
}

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

const PLACEHOLDERS: Record<string, string> = {
  VTEX_ACCOUNT: 'e.g. mystore',
  VTEX_ENVIRONMENT: 'vtexcommercestable',
  VTEX_CURRENCY: 'USD',
  VTEX_SALES_CHANNEL: '1',
  KIBO_API_HOST: 't12345-s67890.sandbox.mozu.com',
  KIBO_AUTH_HOST: 'home.mozu.com',
  KIBO_CLIENT_ID: 'Tenant.App.1.0.0.Release',
  KIBO_CURRENCY: 'USD',
};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="st-submit" disabled={pending}>
      {pending ? 'Connecting and generating your store…' : 'Generate my store'}
    </button>
  );
}

export function StudioForm({ purposes, stacks, templates, gemini, ollamaModel }: Props) {
  const [state, action] = useActionState<StudioFormState, FormData>(createStoreAction, { error: null, values: {} });
  const v = state.values;
  const one = (key: string, fallback: string) => (typeof v[key] === 'string' ? (v[key] as string) : fallback);
  const many = (key: string, fallback: string[]) => (Array.isArray(v[key]) ? (v[key] as string[]) : fallback);
  // A fresh key after each failed submit re-mounts the form so the echoed values show.
  const formKey = JSON.stringify(v);

  return (
    <form key={formKey} action={action} className="st-form">
      {state.error && <p className="st-error" role="alert">{state.error}</p>}

      <fieldset className="st-step">
        <legend><span>1</span> Your brand</legend>
        <label className="st-field">
          Brand name
          <input name="brandName" required minLength={2} maxLength={40} defaultValue={one('brandName', '')} placeholder="e.g. Kavya Threads" />
        </label>
        <label className="st-field">
          Describe the brand
          <textarea name="description" required minLength={10} maxLength={1000} rows={3} defaultValue={one('description', '')}
            placeholder="e.g. Handwoven cotton sarees and kurtas from Bengaluru, made by local weavers. Calm, earthy and premium." />
        </label>
      </fieldset>

      <fieldset className="st-step">
        <legend><span>2</span> What is the site for?</legend>
        <div className="st-cards st-cards--4">
          {purposes.map((p) => (
            <label key={p.id} className={`st-card ${p.enabled ? '' : 'is-disabled'}`}>
              <input type="radio" name="purpose" value={p.id} defaultChecked={one('purpose', 'fashion') === p.id} disabled={!p.enabled} required />
              <strong>{p.label}</strong>
              <small>{p.note}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="st-step">
        <legend><span>3</span> Commerce platform</legend>
        <div className="st-cards st-cards--3">
          {stacks.map((s) => (
            <label key={s.id} className="st-card">
              <input type="radio" name="stack" value={s.id} defaultChecked={one('stack', 'mock') === s.id} required />
              <strong>{s.label}</strong>
              <small>
                {s.id === 'mock' ? 'Sample products, nothing to connect' : `Connect your ${s.label} account`}
              </small>
            </label>
          ))}
        </div>
        {stacks.filter((s) => s.settings.length > 0).map((s) => (
          <div key={s.id} className={`st-connect st-connect--${s.id}`}>
            <p className="st-connect__title">Connect {s.label}</p>
            <div className="st-connect__grid">
              {s.settings.map((f) => (
                <label key={f.key} className="st-field">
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
              We test the connection before creating the store. Settings are saved encrypted for this store only.
            </p>
          </div>
        ))}
      </fieldset>

      <fieldset className="st-step">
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
            Search results
          </label>
          {CONTENT.map((p) => (
            <label key={p.id} className="st-check">
              <input type="checkbox" name="contentPages" value={p.id} defaultChecked={many('contentPages', ['about', 'contact', 'faq']).includes(p.id)} />
              {p.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="st-step">
        <legend><span>5</span> Template</legend>
        <div className="st-cards st-cards--2">
          {templates.map((t, i) => (
            <label key={t.id} className="st-card st-template">
              <input type="radio" name="templateId" value={t.id} defaultChecked={one('templateId', templates[0]?.id ?? '') === t.id || (!v['templateId'] && i === 0)} required />
              <div className="st-template__preview" style={{ background: t.theme.background, color: t.theme.text, fontFamily: t.theme.font === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif' }}>
                <div className="st-template__bar" style={{ background: t.theme.primary }} />
                <div className="st-template__hero" style={{ background: t.theme.primary, color: t.theme.background, borderRadius: t.theme.radius }}>Aa</div>
                <div className="st-template__tiles">
                  {[0, 1, 2].map((n) => (
                    <span key={n} style={{ background: n === 1 ? t.theme.accent : `${t.theme.primary}22`, borderRadius: t.theme.radius }} />
                  ))}
                </div>
              </div>
              <strong>{t.name}</strong>
              <small>{t.description}</small>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="st-step">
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
      </fieldset>

      <fieldset className="st-step">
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
      </fieldset>

      <fieldset className="st-step">
        <legend><span>8</span> AI writer</legend>
        <div className="st-cards st-cards--4">
          <label className="st-card">
            <input type="radio" name="ai" value="auto" defaultChecked={one('ai', 'auto') === 'auto'} />
            <strong>Auto</strong>
            <small>Gemini if a key is set, then a local model</small>
          </label>
          <label className={`st-card ${gemini.ready ? '' : 'is-disabled'}`}>
            <input type="radio" name="ai" value="gemini" disabled={!gemini.ready} defaultChecked={one('ai', 'auto') === 'gemini'} />
            <strong>Gemini</strong>
            <small>{gemini.ready ? gemini.model : 'Add GEMINI_API_KEY to use'}</small>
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
        </div>
      </fieldset>

      <SubmitButton />
    </form>
  );
}
