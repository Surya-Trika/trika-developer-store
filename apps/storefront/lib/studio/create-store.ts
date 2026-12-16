import 'server-only';
import type { ProviderChoice } from '@trika/ai';
import {
  REQUIRED_PAGES,
  StoreConfigSchema,
  type Layout,
  type Oms,
  type PageType,
  type PaymentMethod,
  type SitePurpose,
  type StoreConfig,
} from '@trika/page-schema';
import { applySelection, getTemplate, templatesFor } from '@trika/templates';
import { saveStoreSecrets } from '../secrets';
import { publishSite } from '../site-store';
import { adapters, addLocalStore } from '../stores';
import { DRIBBBLE_UI_REFERENCE_URL, generateSite, selectTemplateWithAi } from './generate';

export interface StudioInput {
  brandName: string;
  logo?: string;
  logoUrl?: string;
  description: string;
  purpose: SitePurpose;
  stack: string;
  packages?: string[];
  /** Connection settings typed in the Studio, keyed by adapter setting (VTEX_ACCOUNT, ...). */
  credentials: Record<string, string>;
  pages: PageType[];
  contentPages: string[];
  layout: { plp: Layout; columns: number };
  payments: PaymentMethod[];
  templateId: string;
  ai: ProviderChoice;
  ownerEmail?: string;
}

export interface StudioResult {
  storeId: string;
  generatedBy: string;
  templateId: string;
  templateReason?: string;
  designReference: string;
  warnings: string[];
}

export interface StackPackage {
  id: string;
  label: string;
  note: string;
  defaultSelected?: boolean;
}

export interface StackOption {
  id: string;
  label: string;
  settings: { key: string; label: string; secret?: boolean; required: boolean; fromServer: boolean }[];
  packages: StackPackage[];
  /** Built-in checkout (placeOrder) or the platform's own hosted checkout. */
  checkout: 'built-in' | 'hosted' | 'not-yet';
  oms: Oms;
}

const PLATFORM_PACKAGES: Record<string, StackPackage[]> = {
  vtex: [
    { id: 'intelligent-search', label: 'Intelligent Search', note: '/api/io/intelligent-search (autocomplete, facets, PLP)', defaultSelected: true },
    { id: 'catalog', label: 'Catalog & SKUs', note: '/api/catalog_system (categories, products, SKUs)', defaultSelected: true },
    { id: 'checkout-orderform', label: 'Checkout (orderForm)', note: '/api/checkout/pub/orderForm (cart, shipping, profile)', defaultSelected: true },
    { id: 'oms', label: 'OMS (Orders)', note: '/api/oms/pvt/orders (order lifecycle & fulfillment)', defaultSelected: true },
    { id: 'pricing', label: 'Pricing & Promotions', note: '/api/pricing & /api/rnb (price tables & promos)' },
  ],
  kibo: [
    { id: 'catalog-search', label: 'Catalog & Search', note: 'catalogStorefront (products, categories, search)', defaultSelected: true },
    { id: 'cart-checkout', label: 'Cart & Checkout', note: 'commerce.cart & commerce.checkout', defaultSelected: true },
    { id: 'orders', label: 'Order Management (OMS)', note: 'commerce.orders (tracking, fulfillment, returns)', defaultSelected: true },
    { id: 'inventory', label: 'Inventory & BOPIS', note: 'inventory (multi-location stock, ship-from-store)', defaultSelected: true },
    { id: 'customers', label: 'Customers & B2B', note: 'commerce.customer (accounts, B2B orgs & price lists)' },
  ],
};

/** What the Studio shows for each platform. fromServer = already set in the server's environment. */
export function stackOptions(): StackOption[] {
  return adapters.list().map((info) => ({
    id: info.id,
    label: info.label,
    settings: info.settings.map((s) => ({ ...s, fromServer: Boolean(process.env[s.key]) })),
    packages: PLATFORM_PACKAGES[info.id] ?? [],
    checkout: info.id === 'mock' ? 'built-in' : info.id === 'vtex' ? 'hosted' : 'not-yet',
    oms: info.id === 'mock' ? 'built-in' : 'platform',
  }));
}

function storeIdFor(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 30) || 'store';
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Settings typed in the Studio win over the server's env; empty values are ignored. */
function connectionSettings(stack: string, typed: Record<string, string>): Record<string, string | undefined> {
  const info = adapters.list().find((a) => a.id === stack);
  return Object.fromEntries(
    (info?.settings ?? []).map((s) => [s.key, typed[s.key]?.trim() || process.env[s.key] || undefined]),
  );
}

/** Builds the adapter and makes one cheap call, so bad settings fail here and not on the live store. */
export async function testConnection(stack: string, typed: Record<string, string>): Promise<void> {
  const adapter = adapters.create(stack, connectionSettings(stack, typed));
  if (!adapter.ping) return;
  try {
    await adapter.ping();
  } catch (error) {
    throw new Error(`Could not connect to ${adapter.info.label}: ${(error as Error).message}`, { cause: error });
  }
}

/** Tests the connection, saves the selection as a store, generates the copy and publishes version 1. */
export async function createStoreFromStudio(input: StudioInput): Promise<StudioResult> {
  const brief = {
    brandName: input.brandName,
    logo: input.logo,
    logoUrl: input.logoUrl,
    purpose: input.purpose,
    description: input.description,
  };
  let templateReason: string | undefined;
  let selectionWarning: string | undefined;
  let template = input.templateId === 'auto' ? undefined : getTemplate(input.templateId);
  if (input.templateId === 'auto') {
    const picked = await selectTemplateWithAi(brief, templatesFor(input.purpose), input.ai);
    template = picked.template;
    templateReason = picked.reason;
    selectionWarning = picked.warning;
  }
  if (!template) throw new Error(`Unknown template "${input.templateId}"`);
  if (!template.purposes.includes(input.purpose)) throw new Error(`Template "${template.name}" is not made for ${input.purpose}`);
  const option = stackOptions().find((s) => s.id === input.stack);
  if (!option) throw new Error(`Unknown platform "${input.stack}"`);

  await testConnection(input.stack, input.credentials);

  const typedSecrets = Object.fromEntries(
    Object.entries(input.credentials).filter(([key, value]) => value.trim() && option.settings.some((s) => s.key === key)),
  );
  const selectedPackages = (input.packages ?? []).filter((p) => option.packages.some((pkg) => pkg.id === p));
  const pages = [...new Set<PageType>([...REQUIRED_PAGES, ...input.pages, ...(input.contentPages.length ? ['content' as const] : [])])];
  const payments: PaymentMethod[] = option.checkout === 'built-in' ? input.payments.filter((p) => p !== 'platform') : ['platform'];

  const store: StoreConfig = StoreConfigSchema.parse({
    id: storeIdFor(input.brandName),
    name: input.brandName,
    domains: [],
    purpose: input.purpose,
    // Server env variables are used for any setting the client left empty.
    stack: {
      adapter: option.id,
      env: Object.fromEntries(option.settings.map((s) => [s.key, s.key])),
      packages: selectedPackages,
      hasCredentials: Object.keys(typedSecrets).length > 0,
    },
    pages,
    contentPages: input.contentPages,
    templateId: template.id,
    layout: input.layout,
    checkout: { payments: payments.length ? payments : ['card'], oms: option.oms },
  });

  const site = await generateSite(brief, template, input.ai);

  if (store.stack.hasCredentials) await saveStoreSecrets(store.id, typedSecrets);
  await publishSite({ storeId: store.id, theme: site.theme, chrome: site.chrome, pages: applySelection(site, store) });

  await addLocalStore(store, input.ownerEmail);

  const warnings = selectionWarning ? [selectionWarning, ...site.warnings] : site.warnings;
  return {
    storeId: store.id,
    generatedBy: site.generatedBy,
    templateId: template.id,
    templateReason,
    designReference: DRIBBBLE_UI_REFERENCE_URL,
    warnings,
  };
}
