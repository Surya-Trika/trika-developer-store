import 'server-only';
import { readFile, writeFile } from 'node:fs/promises';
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
import { applySelection, getTemplate } from '@trika/templates';
import { saveStoreSecrets } from '../secrets';
import { publishSite } from '../site-store';
import { adapters } from '../stores';
import { generateSite } from './generate';

const STORES_FILE = path.join(process.cwd(), 'data', 'stores.json');

export interface StudioInput {
  brandName: string;
  description: string;
  purpose: SitePurpose;
  stack: string;
  /** Connection settings typed in the Studio, keyed by adapter setting (VTEX_ACCOUNT, ...). */
  credentials: Record<string, string>;
  pages: PageType[];
  contentPages: string[];
  layout: { plp: Layout; columns: number };
  payments: PaymentMethod[];
  templateId: string;
  ai: ProviderChoice;
}

export interface StudioResult {
  storeId: string;
  generatedBy: string;
  warnings: string[];
}

export interface StackOption {
  id: string;
  label: string;
  settings: { key: string; label: string; secret?: boolean; required: boolean; fromServer: boolean }[];
  /** Built-in checkout (placeOrder) or the platform's own hosted checkout. */
  checkout: 'built-in' | 'hosted' | 'not-yet';
  oms: Oms;
}

/** What the Studio shows for each platform. fromServer = already set in the server's environment. */
export function stackOptions(): StackOption[] {
  return adapters.list().map((info) => ({
    id: info.id,
    label: info.label,
    settings: info.settings.map((s) => ({ ...s, fromServer: Boolean(process.env[s.key]) })),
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
  const template = getTemplate(input.templateId);
  if (!template) throw new Error(`Unknown template "${input.templateId}"`);
  if (!template.purposes.includes(input.purpose)) throw new Error(`Template "${template.name}" is not made for ${input.purpose}`);
  const option = stackOptions().find((s) => s.id === input.stack);
  if (!option) throw new Error(`Unknown platform "${input.stack}"`);

  await testConnection(input.stack, input.credentials);

  const typedSecrets = Object.fromEntries(
    Object.entries(input.credentials).filter(([key, value]) => value.trim() && option.settings.some((s) => s.key === key)),
  );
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
      hasCredentials: Object.keys(typedSecrets).length > 0,
    },
    pages,
    contentPages: input.contentPages,
    templateId: template.id,
    layout: input.layout,
    checkout: { payments: payments.length ? payments : ['card'], oms: option.oms },
  });

  const site = await generateSite(
    { brandName: input.brandName, purpose: input.purpose, description: input.description },
    template,
    input.ai,
  );

  if (store.stack.hasCredentials) await saveStoreSecrets(store.id, typedSecrets);
  await publishSite({ storeId: store.id, theme: site.theme, chrome: site.chrome, pages: applySelection(site, store) });

  const stores = JSON.parse(await readFile(STORES_FILE, 'utf8')) as unknown[];
  stores.push(store);
  await writeFile(STORES_FILE, `${JSON.stringify(stores, null, 2)}\n`);

  return { storeId: store.id, generatedBy: site.generatedBy, warnings: site.warnings };
}
