import { z } from 'zod';

/** Page types the wizard lets merchants pick. home, plp, pdp and cart are required. */
export const PageTypeSchema = z.enum(['home', 'plp', 'pdp', 'cart', 'checkout', 'search', 'content']);
export type PageType = z.infer<typeof PageTypeSchema>;

export const REQUIRED_PAGES: PageType[] = ['home', 'plp', 'pdp', 'cart', 'checkout'];

export const LayoutSchema = z.enum(['full-width', 'sidebar', 'grid']);
export type Layout = z.infer<typeof LayoutSchema>;

/** Where a section gets its catalog data from. Resolved by the storefront per request. */
export const DataBindingSchema = z.discriminatedUnion('source', [
  z.object({ source: z.literal('collection'), value: z.string().min(1), limit: z.number().int().min(1).max(48).default(8) }),
  z.object({ source: z.literal('category'), value: z.string().min(1), limit: z.number().int().min(1).max(48).default(8) }),
  z.object({ source: z.literal('search'), value: z.string().min(1), limit: z.number().int().min(1).max(48).default(8) }),
  /** The category in the URL (PLP pages). */
  z.object({ source: z.literal('route-category'), limit: z.number().int().min(1).max(48).default(12) }),
  /** The product in the URL (PDP pages). */
  z.object({ source: z.literal('route-product') }),
  /** The shopper's cart (cart page, mini cart). */
  z.object({ source: z.literal('cart') }),
  /** The store's category list (menus, tiles). */
  z.object({ source: z.literal('categories') }),
  /** The store's CMS (e.g. Kibo CMS): promo bar, footer, and banners for the category in the URL. */
  z.object({ source: z.literal('cms-promo-bar') }),
  z.object({ source: z.literal('cms-footer') }),
  z.object({ source: z.literal('cms-category-banners') }),
  /** Category menu with the CMS's mega-menu promos. */
  z.object({ source: z.literal('cms-mega-menu') }),
  /** CMS map settings plus the platform's stores or dealers. */
  z.object({ source: z.literal('store-locator') }),
]);
export type DataBinding = z.infer<typeof DataBindingSchema>;

export const SectionSchema = z.object({
  id: z.string().min(1),
  /** Name of a component in the component registry. */
  component: z.string().min(1),
  props: z.record(z.string(), z.unknown()).default({}),
  data: DataBindingSchema.optional(),
  /** Which area of the layout the section goes in. */
  slot: z.enum(['main', 'sidebar']).default('main'),
});
export type Section = z.infer<typeof SectionSchema>;

export const PageSchema = z.object({
  id: z.string().min(1),
  type: PageTypeSchema,
  title: z.string().min(1),
  /** Only used for content pages, e.g. "/about". */
  path: z.string().startsWith('/').optional(),
  layout: LayoutSchema.default('full-width'),
  sections: z.array(SectionSchema),
});
export type Page = z.infer<typeof PageSchema>;

export const FONT_OPTIONS = [
  { id: 'sans', label: 'Sans serif (System)', category: 'System', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { id: 'serif', label: 'Serif (Classic)', category: 'System', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'inter', label: 'Inter', category: 'Business Sans', stack: '"Inter", system-ui, sans-serif' },
  { id: 'plus-jakarta', label: 'Plus Jakarta Sans', category: 'Startup & Product', stack: '"Plus Jakarta Sans", system-ui, sans-serif' },
  { id: 'dm-sans', label: 'DM Sans', category: 'Geometric Sans', stack: '"DM Sans", system-ui, sans-serif' },
  { id: 'manrope', label: 'Manrope', category: 'Fintech & B2B', stack: '"Manrope", system-ui, sans-serif' },
  { id: 'space-grotesk', label: 'Space Grotesk', category: 'Tech & Developer', stack: '"Space Grotesk", system-ui, sans-serif' },
  { id: 'outfit', label: 'Outfit', category: 'Modern Retail', stack: '"Outfit", system-ui, sans-serif' },
  { id: 'poppins', label: 'Poppins', category: 'Friendly Commerce', stack: '"Poppins", system-ui, sans-serif' },
  { id: 'playfair', label: 'Playfair Display', category: 'Luxury Editorial', stack: '"Playfair Display", Georgia, serif' },
  { id: 'merriweather', label: 'Merriweather', category: 'Heritage Serif', stack: '"Merriweather", Georgia, serif' },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', category: 'Developer Mono', stack: '"JetBrains Mono", ui-monospace, monospace' },
] as const;

export const FontSchema = z.enum([
  'sans',
  'serif',
  'inter',
  'plus-jakarta',
  'dm-sans',
  'manrope',
  'space-grotesk',
  'outfit',
  'poppins',
  'playfair',
  'merriweather',
  'jetbrains-mono',
]);
export type ThemeFont = z.infer<typeof FontSchema>;

export function fontStackFor(font: ThemeFont | string | undefined): string {
  return FONT_OPTIONS.find((f) => f.id === font)?.stack ?? FONT_OPTIONS[0].stack;
}

export const ThemeSchema = z.object({
  primary: z.string(),
  accent: z.string(),
  background: z.string(),
  text: z.string(),
  font: FontSchema.default('sans'),
  radius: z.number().min(0).max(24).default(8),
});
export type Theme = z.infer<typeof ThemeSchema>;

/** Header and footer shared by every page. */
export const ChromeSchema = z.object({
  header: z.array(SectionSchema),
  footer: z.array(SectionSchema),
});
export type Chrome = z.infer<typeof ChromeSchema>;

export const SitePurposeSchema = z.enum(['fashion', 'electronics', 'grocery', 'b2b', 'general']);
export type SitePurpose = z.infer<typeof SitePurposeSchema>;

export const TemplateSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  purposes: z.array(SitePurposeSchema).min(1),
  theme: ThemeSchema,
  chrome: ChromeSchema,
  pages: z.array(PageSchema).min(1),
});
export type Template = z.infer<typeof TemplateSchema>;

export const PaymentMethodSchema = z.enum(['platform', 'card', 'upi', 'cash-on-delivery']);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

/** Where orders go: the platform's OMS, or the built-in demo OMS. */
export const OmsSchema = z.enum(['platform', 'built-in']);
export type Oms = z.infer<typeof OmsSchema>;

/** The wizard's output: everything that decides how a store renders. */
export const StoreConfigSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  /** Hostnames that resolve to this store, e.g. "shop.example.com". */
  domains: z.array(z.string()).default([]),
  purpose: SitePurposeSchema,
  stack: z.object({
    adapter: z.string().min(1),
    /** Names of env variables holding this store's settings, keyed by adapter setting. */
    env: z.record(z.string(), z.string()).default({}),
    /** Selected platform packages/modules (e.g. VTEX Intelligent Search, Kibo Inventory). */
    packages: z.array(z.string()).default([]),
    /** True when the Studio saved this store's own (encrypted) connection settings. */
    hasCredentials: z.boolean().default(false),
  }),
  pages: z.array(PageTypeSchema).refine((p) => REQUIRED_PAGES.every((r) => p.includes(r)), {
    message: `Pages must include ${REQUIRED_PAGES.join(', ')}`,
  }),
  /** Ids of the template's content pages to include, e.g. about, contact, faq. */
  contentPages: z.array(z.string()).default([]),
  templateId: z.string().min(1),
  layout: z
    .object({ plp: LayoutSchema.default('sidebar'), columns: z.number().int().min(2).max(4).default(3) })
    .default({ plp: 'sidebar', columns: 3 }),
  checkout: z
    .object({
      /** "platform" = the platform's own payment setup (VTEX, Kibo). Others apply to the built-in checkout. */
      payments: z.array(PaymentMethodSchema).min(1).default(['card']),
      oms: OmsSchema.default('platform'),
    })
    .default({ payments: ['card'], oms: 'platform' }),
});
export type StoreConfig = z.infer<typeof StoreConfigSchema>;

/** A published snapshot of a store's pages. Every publish adds a new version. */
export const SiteVersionSchema = z.object({
  storeId: z.string(),
  version: z.number().int().min(1),
  publishedAt: z.string(),
  theme: ThemeSchema,
  chrome: ChromeSchema,
  pages: z.array(PageSchema),
});
export type SiteVersion = z.infer<typeof SiteVersionSchema>;
