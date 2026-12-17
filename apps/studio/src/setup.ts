import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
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
import { adapters, badRequest, bus, DATA_DIR, HttpError, serviceClient, TOPICS, withCmsSections } from '@trika/backend-core';
import { saveStoreSecrets } from './secrets';
import { addLocalStore } from './registry';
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
    { id: 'custom-searchspring', label: 'Searchspring', note: 'Custom merchandising, facets & relevance overlay' },
    { id: 'custom-algolia', label: 'Algolia Search', note: 'Instant search index & AI recommendations' },
    { id: 'custom-stripe', label: 'Stripe Payments', note: 'Custom payment gateway & checkout webhooks' },
    { id: 'custom-erp', label: 'Custom ERP / Webhook', note: 'Real-time order sync & inventory feed' },
    { id: 'auth-vtex', label: 'VTEX Core Login', note: 'Shopper email OTP & VTEX ID password sign-in', defaultSelected: true },
    { id: 'auth-google', label: 'Google Login', note: 'Continue with Google OAuth on storefront' },
  ],
  kibo: [
    { id: 'catalog-search', label: 'Catalog & Search', note: 'catalogStorefront (products, categories, search)', defaultSelected: true },
    { id: 'cart-checkout', label: 'Cart & Checkout', note: 'commerce.cart & commerce.checkout', defaultSelected: true },
    { id: 'orders', label: 'Order Management (OMS)', note: 'commerce.orders (tracking, fulfillment, returns)', defaultSelected: true },
    { id: 'inventory', label: 'Inventory & BOPIS', note: 'inventory (multi-location stock, ship-from-store)', defaultSelected: true },
    { id: 'customers', label: 'Customers & B2B', note: 'commerce.customer (accounts, B2B orgs & price lists)' },
  ],
  custom: [
    { id: 'searchspring-search', label: 'Searchspring Search & Merchandising', note: 'search.json (results, facets, sorting, category hierarchy)', defaultSelected: true },
    { id: 'catalog-api', label: 'Custom Catalog API', note: 'GET /products & GET /categories (REST integration)' },
    { id: 'checkout-api', label: 'Built-in Cart, Checkout & OMS', note: 'Card, UPI & Cash on delivery', defaultSelected: true },
  ],
};

/** What the Studio shows for each platform. fromServer = already set in the server's environment. */
export function stackOptions(): StackOption[] {
  return adapters.list().map((info) => ({
    id: info.id,
    label: info.label,
    settings: info.settings.map((s) => ({ ...s, fromServer: Boolean(process.env[s.key]) })),
    packages: PLATFORM_PACKAGES[info.id] ?? [],
    checkout: info.id === 'mock' || info.id === 'custom' ? 'built-in' : info.id === 'vtex' ? 'hosted' : 'not-yet',
    oms: info.id === 'mock' || info.id === 'custom' ? 'built-in' : 'platform',
  }));
}

function storeIdFor(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 30) || 'store';
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Settings typed in the Studio win over the server's env; empty values are ignored.
 * Secret settings come from the env only when nothing was typed: otherwise a
 * client could type their own host and receive the server's secret.
 */
export function connectionSettings(stack: string, typed: Record<string, string | undefined>): Record<string, string | undefined> {
  const info = adapters.list().find((a) => a.id === stack);
  const ownValues = Object.values(typed).some((v) => Boolean(v?.trim()));
  return Object.fromEntries(
    (info?.settings ?? []).map((s) => {
      const own = typed[s.key]?.trim();
      const fromEnv = s.secret && ownValues ? undefined : process.env[s.key];
      return [s.key, own || fromEnv || undefined];
    }),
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

/* ---- Store creation: checked and queued in the request, generated by the worker ---- */

export type GenerationStatus =
  | { status: 'pending'; storeId: string; brandName: string; createdAt: string }
  | { status: 'ready'; storeId: string; brandName: string; createdAt: string; finishedAt: string; result: StudioResult }
  | { status: 'failed'; storeId: string; brandName: string; createdAt: string; finishedAt: string; error: string };

const GENERATIONS_DIR = path.join(DATA_DIR, 'generations');
const generationFile = (storeId: string) => path.join(GENERATIONS_DIR, `${storeId.replace(/[^a-z0-9-]/g, '')}.json`);

async function writeGeneration(status: GenerationStatus): Promise<void> {
  await mkdir(GENERATIONS_DIR, { recursive: true });
  await writeFile(generationFile(status.storeId), JSON.stringify(status, null, 2));
}

/** The generation status, or, for stores made before generation was a job, the old data/sites/<id>/generation.json. */
export async function readGeneration(storeId: string): Promise<GenerationStatus | null> {
  try {
    return JSON.parse(await readFile(generationFile(storeId), 'utf8')) as GenerationStatus;
  } catch {
    try {
      const legacy = JSON.parse(await readFile(path.join(DATA_DIR, 'sites', storeId.replace(/[^a-z0-9-]/g, ''), 'generation.json'), 'utf8'));
      return { status: 'ready', storeId, brandName: '', createdAt: legacy.createdAt, finishedAt: legacy.createdAt, result: legacy };
    } catch {
      return null;
    }
  }
}

/** What the queued job carries: the input without credentials (those are saved encrypted before queueing). */
type JobInput = Omit<StudioInput, 'credentials'> & { hasCredentials: boolean };

/**
 * Checks everything that can fail fast (platform, template, connection),
 * saves the store's own connection settings, and queues the AI generation.
 * Returns the reserved store id; the store appears once the worker is done.
 */
export async function queueStoreCreation(input: StudioInput): Promise<{ storeId: string }> {
  if (input.templateId !== 'auto') {
    const template = getTemplate(input.templateId);
    if (!template) throw badRequest(`Unknown template "${input.templateId}"`);
    if (!template.purposes.includes(input.purpose)) throw badRequest(`Template "${template.name}" is not made for ${input.purpose}`);
  }
  const option = stackOptions().find((s) => s.id === input.stack);
  if (!option) throw badRequest(`Unknown platform "${input.stack}"`);

  try {
    await testConnection(input.stack, input.credentials);
  } catch (error) {
    throw badRequest((error as Error).message);
  }

  const storeId = storeIdFor(input.brandName);
  const typedSecrets = Object.fromEntries(
    Object.entries(input.credentials).filter(([key, value]) => value.trim() && option.settings.some((s) => s.key === key)),
  );
  const hasCredentials = Object.keys(typedSecrets).length > 0;
  if (hasCredentials) await saveStoreSecrets(storeId, typedSecrets);

  const job: JobInput = { ...input, hasCredentials };
  delete (job as Partial<StudioInput>).credentials;
  await writeGeneration({ status: 'pending', storeId, brandName: input.brandName, createdAt: new Date().toISOString() });
  try {
    await bus().publish(TOPICS.studioJobs, { type: 'studio.generate-site', storeId, input: job }, storeId);
  } catch (error) {
    await writeGeneration({
      status: 'failed', storeId, brandName: input.brandName, createdAt: new Date().toISOString(), finishedAt: new Date().toISOString(),
      error: 'Could not queue the generation job',
    });
    throw new HttpError(503, `Could not queue the store generation (is Kafka running?): ${(error as Error).message}`);
  }
  return { storeId };
}

/** The worker side: picks the template, writes the copy with AI, publishes version 1 through cms, saves the store. */
export async function runStoreGeneration(storeId: string, raw: unknown, heartbeat: () => Promise<void>): Promise<void> {
  const input = raw as JobInput;
  const pending = await readGeneration(storeId);
  // Done already (a redelivered message) or cancelled (the store was deleted while queued).
  if (!pending || pending.status !== 'pending') return;
  const createdAt = pending.createdAt;
  // AI calls can take minutes: keep the Kafka consumer's session alive meanwhile.
  const beat = setInterval(() => heartbeat().catch(() => undefined), 5_000);
  try {
    const result = await generateStore(storeId, input);
    await writeGeneration({ status: 'ready', storeId, brandName: input.brandName, createdAt, finishedAt: new Date().toISOString(), result });
  } catch (error) {
    console.error(`Generating store ${storeId} failed:`, error);
    await writeGeneration({
      status: 'failed',
      storeId,
      brandName: input.brandName,
      createdAt,
      finishedAt: new Date().toISOString(),
      error: (error as Error).message.slice(0, 300),
    });
  } finally {
    clearInterval(beat);
  }
}

async function generateStore(storeId: string, input: JobInput): Promise<StudioResult> {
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

  const selectedPackages = (input.packages ?? []).filter((p) => option.packages.some((pkg) => pkg.id === p));
  const pages = [...new Set<PageType>([...REQUIRED_PAGES, ...input.pages, ...(input.contentPages.length ? ['content' as const] : [])])];
  const payments: PaymentMethod[] = option.checkout === 'built-in' ? input.payments.filter((p) => p !== 'platform') : ['platform'];

  const store: StoreConfig = StoreConfigSchema.parse({
    id: storeId,
    name: input.brandName,
    domains: [],
    purpose: input.purpose,
    // Server env variables are used for any setting the client left empty.
    stack: {
      adapter: option.id,
      env: Object.fromEntries(option.settings.map((s) => [s.key, s.key])),
      packages: selectedPackages,
      hasCredentials: input.hasCredentials,
    },
    pages,
    contentPages: input.contentPages,
    templateId: template.id,
    layout: input.layout,
    checkout: { payments: payments.length ? payments : ['card'], oms: option.oms },
  });

  const site = await generateSite(brief, template, input.ai);

  // Version 1 is published by cms, which owns site versions.
  await serviceClient('cms').post(`/internal/stores/${store.id}/seed`, {
    store,
    site: { theme: site.theme, ...withCmsSections({ chrome: site.chrome, pages: applySelection(site, store) }, store) },
  });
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
