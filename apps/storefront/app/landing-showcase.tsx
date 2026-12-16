'use client';

import { useState } from 'react';
import Link from 'next/link';

interface ShowcaseMode {
  id: string;
  label: string;
  badge: string;
  title: string;
  subtitle: string;
  accent: string;
  demoHref: string;
  demoLabel: string;
  metrics: { label: string; value: string }[];
  snippet: string;
}

const MODES: ShowcaseMode[] = [
  {
    id: 'ai-studio',
    label: 'AI Design Engine',
    badge: 'Gemini · Claude · Ollama',
    title: 'Generate brand copy, WCAG-safe palettes & full pages',
    subtitle: 'Eight-step guided Studio writes every section, validates contrast at 4.5:1, and publishes v1 immediately.',
    accent: '#7c6cff',
    demoHref: '/?store=atelier-demo',
    demoLabel: 'Preview Atelier Store →',
    metrics: [
      { label: 'WCAG Contrast', value: '≥ 4.5:1' },
      { label: 'Publish Time', value: '< 1.2s' },
      { label: 'Rollback', value: '1-Click' },
    ],
    snippet: `theme: {\n  primary: "#1e1b4b",\n  accent:  "#7c6cff",\n  radius:  14,\n  glass:   "blur(18px)"\n}`,
  },
  {
    id: 'vtex',
    label: 'VTEX Live',
    badge: 'Intelligent Search + OrderForm',
    title: 'Connect your VTEX account with encrypted per-store keys',
    subtitle: 'Live catalog, category facets, Intelligent Search sorts, and seamless handoff to VTEX hosted checkout.',
    accent: '#f71963',
    demoHref: '/?store=vtex-demo',
    demoLabel: 'Preview VTEX Demo →',
    metrics: [
      { label: 'Catalog Sync', value: 'Real-time' },
      { label: 'Credentials', value: 'AES-GCM' },
      { label: 'Checkout', value: 'VTEX Hosted' },
    ],
    snippet: `adapter: "vtex",\nfeatures: [\n  "intelligent-search",\n  "orderForm-cart",\n  "hosted-checkout"\n]`,
  },
  {
    id: 'kibo',
    label: 'Kibo Commerce',
    badge: 'Unified Commerce API',
    title: 'Composable Kibo storefront with zero boilerplate',
    subtitle: 'Swap adapters without touching UI components—type:ui stays decoupled from commerce backends.',
    accent: '#06b6d4',
    demoHref: '/?store=kibo-demo',
    demoLabel: 'Preview Kibo Demo →',
    metrics: [
      { label: 'Architecture', value: 'Adapter SDK' },
      { label: 'Rendering', value: 'Next.js SSR' },
      { label: 'Boundaries', value: 'Enforced' },
    ],
    snippet: `adapter: "kibo",\nsdk: "@trika/commerce-sdk",\nisolated: true`,
  },
  {
    id: 'builder',
    label: 'Page Builder',
    badge: 'Draft · Preview · Publish',
    title: 'Visual section composer with instant version history',
    subtitle: 'Reorder hero, bento grids, spotlights, and product carousels with live draft preview and zero downtime.',
    accent: '#10b981',
    demoHref: '/?store=street-demo',
    demoLabel: 'Preview Street Store →',
    metrics: [
      { label: 'Sections', value: 'Schema-typed' },
      { label: 'Preview', value: '?preview=draft' },
      { label: 'Versioning', value: 'v1 → vN' },
    ],
    snippet: `sections: [\n  "hero", "bentoGrid",\n  "productGrid", "spotlight",\n  "reviews", "newsletter"\n]`,
  },
];

export function LandingShowcase() {
  const [activeId, setActiveId] = useState(MODES[0].id);
  const active = MODES.find((m) => m.id === activeId) ?? MODES[0];

  return (
    <div className="lp-showcase" style={{ ['--showcase-accent' as string]: active.accent }}>
      <div className="lp-showcase__tabs" role="tablist" aria-label="Interactive platform preview">
        {MODES.map((m) => {
          const isActive = m.id === active.id;
          return (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`lp-showcase__tab ${isActive ? 'is-active' : ''}`}
              onClick={() => setActiveId(m.id)}
            >
              <span className="lp-showcase__dot" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      <div className="lp-showcase__frame" key={active.id}>
        <div className="lp-showcase__chrome">
          <div className="lp-showcase__dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <span className="lp-showcase__url">trika.store / {active.id}</span>
          <span className="lp-showcase__pill">{active.badge}</span>
        </div>

        <div className="lp-showcase__body">
          <div className="lp-showcase__info">
            <h3>{active.title}</h3>
            <p>{active.subtitle}</p>
            <div className="lp-showcase__metrics">
              {active.metrics.map((metric) => (
                <div key={metric.label} className="lp-showcase__metric">
                  <strong>{metric.value}</strong>
                  <span>{metric.label}</span>
                </div>
              ))}
            </div>
            <Link href={active.demoHref} prefetch={false} className="lp-btn lp-btn--sm">
              {active.demoLabel}
            </Link>
          </div>

          <pre className="lp-showcase__code" aria-label={`${active.label} configuration snippet`}>
            <code>{active.snippet}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
