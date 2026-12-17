import 'server-only';
import type { z } from 'zod';
import { componentRegistry } from '@trika/components';
import type { Section } from '@trika/page-schema';

/** One editable prop, worked out from the component's Zod schema. */
export type Field =
  | { key: string; kind: 'text'; long: boolean; optional: boolean }
  | { key: string; kind: 'number'; optional: boolean }
  | { key: string; kind: 'boolean' }
  | { key: string; kind: 'enum'; options: string[] }
  | { key: string; kind: 'json'; optional: boolean };

interface Def {
  type: string;
  innerType?: z.ZodType;
  shape?: Record<string, z.ZodType>;
  entries?: Record<string, string>;
}
const defOf = (s: z.ZodType) => (s as unknown as { _zod: { def: Def } })._zod.def;

const LONG_TEXT = new Set(['body', 'text', 'subheading', 'answer', 'address']);

const LABELS: Record<string, string> = {
  ctaLabel: 'Button text',
  ctaHref: 'Button link',
  addToCartLabel: 'Add to cart button',
  checkoutLabel: 'Checkout button',
  emptyText: 'Empty cart text',
  showSort: 'Show sorting',
  showSearch: 'Show search',
  showDescription: 'Show description',
  logo: 'Logo wordmark',
  logoUrl: 'Logo image URL',
};

/** A readable label for a prop key, e.g. "ctaHref" -> "Button link". */
export function fieldLabel(key: string): string {
  return LABELS[key] ?? key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

/** Lists a component's editable props in schema order. */
export function fieldsFor(component: string): Field[] {
  const entry = componentRegistry[component];
  if (!entry) return [];
  const shape = defOf(entry.props).shape ?? {};
  return Object.entries(shape).map(([key, schema]) => {
    let s = schema;
    let optional = false;
    while (['optional', 'default', 'nullable'].includes(defOf(s).type) && defOf(s).innerType) {
      optional = optional || defOf(s).type !== 'nullable';
      s = defOf(s).innerType as z.ZodType;
    }
    const def = defOf(s);
    switch (def.type) {
      case 'string': return { key, kind: 'text', long: LONG_TEXT.has(key), optional };
      case 'number': return { key, kind: 'number', optional };
      case 'boolean': return { key, kind: 'boolean' };
      case 'enum': return { key, kind: 'enum', options: Object.values(def.entries ?? {}) };
      default: return { key, kind: 'json', optional };
    }
  });
}

/** Reads a submitted section form back into props, then validates them with the component schema. */
export function propsFromForm(component: string, form: FormData): { props?: Record<string, unknown>; error?: string } {
  const props: Record<string, unknown> = {};
  for (const f of fieldsFor(component)) {
    const raw = form.get(`prop.${f.key}`);
    if (f.kind === 'boolean') {
      props[f.key] = raw === 'on';
      continue;
    }
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) {
      if (f.kind === 'text' && !f.optional) return { error: `${fieldLabel(f.key)} is required` };
      continue; // empty = use the default / leave optional out
    }
    if (f.kind === 'number') props[f.key] = Number(text);
    else if (f.kind === 'json') {
      try {
        props[f.key] = JSON.parse(text);
      } catch {
        return { error: `"${f.key}" is not valid JSON` };
      }
    } else props[f.key] = text;
  }
  const entry = componentRegistry[component];
  const result = entry?.props.safeParse(props);
  if (!result?.success) {
    const issue = result?.error.issues[0];
    return { error: issue ? `${issue.path.join('.') || 'value'}: ${issue.message}` : `Unknown component "${component}"` };
  }
  return { props };
}

/** Sections a merchant can add from the builder, with starting content. */
export const ADDABLE: Record<string, Pick<Section, 'props' | 'data'>> = {
  hero: {
    props: {
      eyebrow: 'Season 2026',
      heading: 'Elevated essentials for modern living',
      subheading: 'Thoughtfully crafted pieces designed for everyday comfort, durability, and effortless style.',
      ctaLabel: 'Explore collection',
      ctaHref: '/c',
      align: 'left',
      tone: 'primary',
    },
  },
  'bento-grid': {
    props: {
      heading: 'Designed for modern commerce',
      subheading: 'Crafted details across every collection.',
      items: [
        { badge: 'Signature', title: 'Curated flagship collection', description: 'Built with durable materials and timeless proportions.' },
        { badge: 'Express', title: '24h dispatch', description: 'Tracked shipping worldwide.' },
        { badge: 'Quality', title: 'Verified craft', description: 'Inspected before every shipment.' },
        { badge: 'Care', title: '30-day returns', description: 'Simple, no-hassle exchanges.' },
      ],
    },
  },
  'feature-strip': {
    props: {
      heading: 'The storefront promise',
      items: [
        { badge: '01', title: 'Fast delivery', description: 'Same-day dispatch on orders before 4pm.' },
        { badge: '02', title: 'Secure checkout', description: 'Encrypted payments & instant confirmation.' },
        { badge: '03', title: 'Easy returns', description: '30-day return window on every order.' },
        { badge: '04', title: '24/7 support', description: 'Real specialists ready to help.' },
      ],
    },
  },
  testimonials: {
    props: {
      heading: 'What our customers say',
      items: [
        { quote: 'Remarkable quality and arrived faster than expected.', author: 'Aarav M.', role: 'Verified buyer', rating: 5 },
        { quote: 'Clean design, effortless checkout, and great packaging.', author: 'Priya S.', role: 'Repeat customer', rating: 5 },
        { quote: 'My go-to store whenever I need something reliable.', author: 'Daniel K.', role: 'Verified buyer', rating: 5 },
      ],
    },
  },
  'stats-band': {
    props: {
      items: [
        { value: '50K+', label: 'Happy customers', note: 'Across 30+ countries' },
        { value: '4.9★', label: 'Average rating', note: 'From verified reviews' },
        { value: '24h', label: 'Fast dispatch', note: 'On in-stock items' },
        { value: '100%', label: 'Authentic', note: 'Quality guaranteed' },
      ],
    },
  },
  'media-spotlight': {
    props: {
      eyebrow: 'Spotlight',
      heading: 'Crafted for everyday performance',
      body: 'Explore our newest release, combining clean geometry with durable finishes.',
      ctaLabel: 'Explore collection',
      ctaHref: '/search?q=',
    },
  },
  'newsletter-box': {
    props: {
      eyebrow: 'Community',
      heading: 'Get early access to drops & offers',
      subheading: 'No spam—only new arrivals and curated releases.',
      placeholder: 'you@example.com',
      buttonLabel: 'Subscribe',
    },
  },
  'product-grid': {
    props: { heading: 'Featured slider', columns: 4, layout: 'slider', ctaLabel: 'View all', ctaHref: '/c' },
    data: { source: 'collection', value: 'new', limit: 8 },
  },
  'category-tiles': { props: { heading: 'Shop by category' }, data: { source: 'categories' } },
  'promo-banner': {
    props: {
      heading: 'Limited-time seasonal edit — up to 25% off',
      text: 'Complimentary express shipping on orders over $100.',
      ctaLabel: 'Shop the edit',
      ctaHref: '/c',
    },
  },
  'rich-text': {
    props: {
      heading: 'Our craft & philosophy',
      body: 'We partner with independent studios and ethical manufacturers to bring you enduring products built for daily use.\n\nEvery release is tested for longevity, comfort, and minimal environmental footprint.',
    },
  },
  'announcement-bar': { props: { text: 'Free express shipping on all orders over $100 · 30-day returns' } },
  // Filled from the store's CMS (Kibo stores with Kibo CMS); offered only where a CMS is connected.
  'cms-promo-bar': { props: {}, data: { source: 'cms-promo-bar' } },
  'cms-footer': { props: {}, data: { source: 'cms-footer' } },
  'cms-category-banners': { props: { position: 'top' }, data: { source: 'cms-category-banners' } },
  'cms-mega-menu': { props: { maxCategories: 8 }, data: { source: 'cms-mega-menu' } },
  'store-locator': { props: { heading: 'Find a dealer' }, data: { source: 'store-locator' } },
  'contact-details': {
    props: {
      heading: 'Get in touch',
      email: 'support@trikastore.example',
      phone: '+91 80 4123 4567',
      address: '42 Residency Road, Bengaluru 560025',
      hours: 'Mon–Sat, 9:30 AM – 6:30 PM IST',
    },
  },
  'faq-list': {
    props: {
      heading: 'Frequently asked questions',
      items: [
        { question: 'How fast do orders ship?', answer: 'In-stock items dispatch within 24 hours with live tracking.' },
        { question: 'What is your return policy?', answer: 'You can return or exchange unworn items within 30 days of delivery.' },
        { question: 'Do you support international delivery?', answer: 'Yes, we ship to 30+ countries with duties calculated at checkout.' },
      ],
    },
  },
};
