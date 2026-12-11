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
  hero: { props: { heading: 'New heading', subheading: 'Add a short line here.', ctaLabel: 'Shop now', ctaHref: '/', align: 'left', tone: 'primary' } },
  'product-grid': { props: { heading: 'Featured products', columns: 4 }, data: { source: 'collection', value: 'new', limit: 4 } },
  'category-tiles': { props: { heading: 'Shop by category' }, data: { source: 'categories' } },
  'promo-banner': { props: { heading: 'New offer', text: 'Describe the offer.', ctaLabel: 'Shop now', ctaHref: '/' } },
  'rich-text': { props: { heading: 'About us', body: 'Write something here.' } },
  'announcement-bar': { props: { text: 'Free shipping on all orders' } },
  'contact-details': { props: { heading: 'Contact us', email: 'hello@example.com' } },
  'faq-list': { props: { heading: 'Frequently asked questions', items: [{ question: 'Question?', answer: 'Answer.' }] } },
};
