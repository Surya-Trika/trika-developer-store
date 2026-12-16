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

export const ThemeSchema = z.object({
  primary: z.string(),
  accent: z.string(),
  background: z.string(),
  text: z.string(),
  font: z.enum(['sans', 'serif']).default('sans'),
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
