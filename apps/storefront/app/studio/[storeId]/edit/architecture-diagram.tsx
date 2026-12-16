'use client';

import { useState } from 'react';

interface ArchNode {
  id: string;
  title: string;
  tag: string;
  folder: string;
  summary: string;
  files: string[];
  connectsTo: string[];
}

interface FlowPos {
  x: number;
  y: number;
  short: string;
}

const NODE_W = 172;
const NODE_H = 38;

const FLOW_POS: Record<string, FlowPos> = {
  app: { x: 18, y: 42, short: '1. src/app/' },
  ui: { x: 18, y: 110, short: '2. shared/ui/' },
  cms: { x: 256, y: 12, short: '3. domains/cms/' },
  catalog: { x: 256, y: 58, short: '4. domains/catalog/' },
  cart: { x: 256, y: 104, short: '5. domains/cart/' },
  checkout: { x: 256, y: 150, short: '6. domains/checkout/' },
  infra: { x: 494, y: 58, short: '9. Platform Adapter' },
  extras: { x: 494, y: 126, short: '8. Optional Domains' },
  config: { x: 730, y: 92, short: '7. shared/config/' },
};

const EDGES: [string, string][] = [
  ['app', 'ui'],
  ['app', 'cms'],
  ['app', 'catalog'],
  ['app', 'cart'],
  ['app', 'checkout'],
  ['ui', 'cms'],
  ['ui', 'config'],
  ['catalog', 'infra'],
  ['cart', 'infra'],
  ['checkout', 'infra'],
  ['checkout', 'extras'],
  ['infra', 'config'],
];

function edgePath(fromId: string, toId: string): string {
  const a = FLOW_POS[fromId];
  const b = FLOW_POS[toId];
  if (!a || !b) return '';

  // Vertical same-column link
  if (a.x === b.x) {
    const x = a.x + NODE_W / 2;
    const y1 = a.y + NODE_H;
    const y2 = b.y - 4;
    return `M ${x} ${y1} L ${x} ${y2}`;
  }

  // Left-to-right smooth horizontal Bezier curve
  const x1 = a.x + NODE_W;
  const y1 = a.y + NODE_H / 2;
  const x2 = b.x - 4;
  const y2 = b.y + NODE_H / 2;
  const midX = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
}

interface Props {
  storeId: string;
  storeName: string;
  adapter: string;
  templateId: string;
  liveVersion: number;
  pageCount: number;
  packages: string[];
}

export function ArchitectureDiagram({ storeId, storeName, adapter, templateId, liveVersion, pageCount, packages }: Props) {
  const clientFile =
    adapter === 'vtex'
      ? 'src/domains/catalog/infrastructure/vtex-client.ts'
      : adapter === 'kibo'
        ? 'src/domains/catalog/infrastructure/kibo-client.ts'
        : 'src/domains/catalog/infrastructure/adapter.ts';

  const optionalFiles = [
    ...(adapter === 'vtex' && packages.includes('pricing')
      ? ['src/domains/pricing/infrastructure/vtex-pricing.adapter.ts']
      : []),
    ...(adapter === 'kibo' && packages.includes('inventory')
      ? ['src/domains/inventory/infrastructure/kibo-inventory.adapter.ts']
      : []),
    ...(adapter === 'kibo' && packages.includes('customers')
      ? ['src/domains/customer/infrastructure/kibo-customer.adapter.ts']
      : []),
    '.env.example',
    'package.json',
  ];

  const nodes: ArchNode[] = [
    {
      id: 'app',
      title: '1. App Router Pages',
      tag: 'Presentation · Next.js',
      folder: 'src/app/',
      summary: `Standalone Next.js routes generated for ${storeName}: Home, Category PLP, Product PDP, Cart, Checkout, and content pages.`,
      files: [
        'src/app/layout.tsx',
        'src/app/globals.css',
        'src/app/page.tsx',
        'src/app/c/[slug]/page.tsx',
        'src/app/p/[slug]/page.tsx',
        'src/app/cart/page.tsx',
        'src/app/checkout/page.tsx',
      ],
      connectsTo: ['ui', 'cms', 'catalog', 'cart', 'checkout'],
    },
    {
      id: 'ui',
      title: '2. Section Renderer & UI',
      tag: 'Shared UI',
      folder: 'src/shared/ui/',
      summary: `Renders ${storeName}'s sections (Hero, Bento, ProductGrid/Slider, Spotlight, Reviews) using the active theme CSS variables.`,
      files: ['src/shared/ui/SectionRenderer.tsx', 'src/app/globals.css'],
      connectsTo: ['cms', 'config'],
    },
    {
      id: 'cms',
      title: '3. CMS Domain',
      tag: 'DDD · Content & Theme',
      folder: 'src/domains/cms/',
      summary: `Stores ${storeName}'s exported pages, header/footer chrome, and theme tokens in site.config.json.`,
      files: [
        'src/domains/cms/domain/page.types.ts',
        'src/domains/cms/application/page.service.ts',
        'src/domains/cms/infrastructure/site.config.json',
      ],
      connectsTo: [],
    },
    {
      id: 'catalog',
      title: '4. Catalog Domain',
      tag: 'DDD · Products & Facets',
      folder: 'src/domains/catalog/',
      summary: `Domain entities, repository interface, and catalog service powering ${storeName}'s product listings, search, and PDP.`,
      files: [
        'src/domains/catalog/domain/entities.ts',
        'src/domains/catalog/domain/repository.ts',
        'src/domains/catalog/application/catalog.service.ts',
      ],
      connectsTo: ['infra'],
    },
    {
      id: 'cart',
      title: '5. Cart Domain',
      tag: 'DDD · Shopping Cart',
      folder: 'src/domains/cart/',
      summary: 'Manages line items, quantities, and cart subtotal isolated behind a clean repository contract.',
      files: [
        'src/domains/cart/domain/entities.ts',
        'src/domains/cart/domain/repository.ts',
        'src/domains/cart/application/cart.service.ts',
      ],
      connectsTo: ['infra'],
    },
    {
      id: 'checkout',
      title: '6. Checkout Domain',
      tag: 'DDD · Orders & Payment',
      folder: 'src/domains/checkout/',
      summary: `Handles ${adapter === 'vtex' ? 'VTEX hosted orderForm handoff' : 'order placement & payment validation'} for ${storeName}.`,
      files: [
        'src/domains/checkout/infrastructure/checkout.adapter.ts',
        'src/app/checkout/page.tsx',
      ],
      connectsTo: ['infra', 'extras'],
    },
    {
      id: 'config',
      title: '7. Store Config',
      tag: 'Shared Config',
      folder: 'src/shared/config/',
      summary: `Exports ${storeName}'s store ID (${storeId}), purpose, selected layout, and ${adapter.toUpperCase()} platform settings.`,
      files: ['src/shared/config/store.config.ts'],
      connectsTo: [],
    },
    {
      id: 'extras',
      title: '8. Optional DDD Modules',
      tag: packages.length > 0 ? `${packages.length} modules` : 'Project Root',
      folder: 'src/domains/{pricing,inventory,customer}/',
      summary: `Additional DDD modules scaffolded from ${storeName}'s selected platform packages (${packages.join(', ') || 'core'}).`,
      files: optionalFiles,
      connectsTo: [],
    },
    {
      id: 'infra',
      title: `9. ${adapter.toUpperCase()} Infrastructure`,
      tag: `Adapter · ${adapter}`,
      folder: 'src/domains/*/infrastructure/',
      summary: `Implements catalog, cart, and checkout repositories against the ${adapter.toUpperCase()} commerce backend.`,
      files: [
        clientFile,
        'src/domains/catalog/infrastructure/adapter.ts',
        'src/domains/cart/infrastructure/cart.adapter.ts',
        'src/domains/checkout/infrastructure/checkout.adapter.ts',
      ],
      connectsTo: ['config'],
    },
  ];

  const [selectedId, setSelectedId] = useState<string>('app');
  const active = nodes.find((n) => n.id === selectedId) ?? nodes[0]!;

  return (
    <div className="st-arch">
      <div className="st-panel st-arch__main">
        <div className="st-pattern-head">
          <div>
            <h2>{storeName} — Generated Storefront Code Architecture (DDD)</h2>
            <p className="st-muted">
              Architecture of the standalone Next.js DDD codebase exported by <strong>Download code</strong> for <strong>{storeName}</strong>. Click any layer to inspect its folders and flow.
            </p>
          </div>
          <div className="st-arch__pills">
            <span className="st-meta-pill">Store: {storeId}</span>
            <span className="st-meta-pill">Adapter: {adapter}</span>
            <span className="st-meta-pill">Template: {templateId}</span>
            <span className="st-meta-pill">v{liveVersion} · {pageCount} pages</span>
          </div>
        </div>

        <div className="st-arch__grid">
          {nodes.map((node) => {
            const isSelected = node.id === active.id;
            const isConnected = active.connectsTo.includes(node.id) || node.connectsTo.includes(active.id);
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                className={`st-arch__node ${isSelected ? 'is-active' : ''} ${isConnected ? 'is-linked' : ''}`}
              >
                <span className="st-meta-pill">{node.tag}</span>
                <strong>{node.title}</strong>
                <code>{node.folder}</code>
              </button>
            );
          })}
        </div>

        <div className="st-arch__detail">
          <div className="st-pattern-head">
            <h3>{active.title}</h3>
            <span className="st-status">{active.tag}</span>
          </div>
          <p>{active.summary}</p>
          <div className="st-arch__cols">
            <div>
              <strong>Generated files in {storeName}</strong>
              <ul>
                {active.files.map((f) => (
                  <li key={f}><code>{f}</code></li>
                ))}
              </ul>
            </div>
            <div>
              <strong>Connects to</strong>
              {active.connectsTo.length === 0 ? (
                <p className="st-muted">Leaf layer (no downstream domain dependencies)</p>
              ) : (
                <ul>
                  {active.connectsTo.map((id) => {
                    const target = nodes.find((n) => n.id === id);
                    return target ? (
                      <li key={id}>
                        <button type="button" className="ts-link" onClick={() => setSelectedId(target.id)}>
                          {target.title} ({target.folder})
                        </button>
                      </li>
                    ) : null;
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="st-flow">
          <div className="st-pattern-head">
            <strong>{storeName} — DDD Request &amp; Layer Flow</strong>
            <span className="st-muted">Highlighted path for {active.title}</span>
          </div>
          <svg viewBox="0 0 920 202" className="st-flow__svg" role="img" aria-label={`${storeName} DDD architecture flow diagram`}>
            <defs>
              <marker id="flow-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#cbd5e1" />
              </marker>
              <marker id="flow-arrow-active" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#4b3fd1" />
              </marker>
            </defs>

            {EDGES.map(([fromId, toId]) => {
              const isHot = fromId === active.id || toId === active.id;
              if (isHot) return null;
              return (
                <path
                  key={`${fromId}-${toId}`}
                  d={edgePath(fromId, toId)}
                  fill="none"
                  className="st-flow__edge"
                  markerEnd="url(#flow-arrow)"
                />
              );
            })}

            {EDGES.map(([fromId, toId]) => {
              const isHot = fromId === active.id || toId === active.id;
              if (!isHot) return null;
              return (
                <path
                  key={`${fromId}-${toId}-hot`}
                  d={edgePath(fromId, toId)}
                  fill="none"
                  className="st-flow__edge is-hot"
                  markerEnd="url(#flow-arrow-active)"
                />
              );
            })}

            {nodes.map((node) => {
              const pos = FLOW_POS[node.id];
              if (!pos) return null;
              const isSelected = node.id === active.id;
              const isLinked = active.connectsTo.includes(node.id) || node.connectsTo.includes(active.id);
              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  className={`st-flow__node ${isSelected ? 'is-active' : ''} ${isLinked ? 'is-linked' : ''}`}
                  onClick={() => setSelectedId(node.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(node.id);
                    }
                  }}
                >
                  <rect width={NODE_W} height={NODE_H} rx={10} />
                  <text x={12} y={18} className="st-flow__title">{pos.short}</text>
                  <text x={12} y={31} className="st-flow__sub">{node.tag}</text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}
