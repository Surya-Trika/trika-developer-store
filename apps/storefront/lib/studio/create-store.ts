import 'server-only';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ProviderChoice } from '@trika/ai';
import { REQUIRED_PAGES, StoreConfigSchema, type PageType, type SitePurpose, type StoreConfig } from '@trika/page-schema';
import { getTemplate } from '@trika/templates';
import { adapters } from '../stores';
import { publishSite } from '../site-store';
import { generateSite } from './generate';

const STORES_FILE = path.join(process.cwd(), 'data', 'stores.json');

export interface StudioInput {
  brandName: string;
  description: string;
  purpose: SitePurpose;
  stack: string;
  pages: PageType[];
  templateId: string;
  ai: ProviderChoice;
}

export interface StudioResult {
  storeId: string;
  generatedBy: string;
  warnings: string[];
}

/** A stack is usable when all its required settings are present in the environment. */
export function stackAvailability(): { id: string; label: string; ready: boolean; missing: string[] }[] {
  return adapters.list().map((info) => {
    const missing = info.settings.filter((s) => s.required && !process.env[s.key]).map((s) => s.key);
    return { id: info.id, label: info.label, ready: missing.length === 0, missing };
  });
}

function storeIdFor(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 30) || 'store';
  return `${base}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Saves the selection as a store config, generates the copy, and publishes version 1. */
export async function createStoreFromStudio(input: StudioInput): Promise<StudioResult> {
  const template = getTemplate(input.templateId);
  if (!template) throw new Error(`Unknown template "${input.templateId}"`);
  if (!template.purposes.includes(input.purpose)) throw new Error(`Template "${template.name}" is not made for ${input.purpose}`);

  const info = adapters.list().find((a) => a.id === input.stack);
  if (!info) throw new Error(`Unknown stack "${input.stack}"`);

  const pages = [...new Set<PageType>([...REQUIRED_PAGES, ...input.pages])];
  const store: StoreConfig = StoreConfigSchema.parse({
    id: storeIdFor(input.brandName),
    name: input.brandName,
    domains: [],
    purpose: input.purpose,
    // Settings are read from env variables with the same names as the adapter's settings.
    stack: { adapter: info.id, env: Object.fromEntries(info.settings.map((s) => [s.key, s.key])) },
    pages,
    templateId: template.id,
  });

  const site = await generateSite(
    { brandName: input.brandName, purpose: input.purpose, description: input.description },
    template,
    input.ai,
  );

  await publishSite({
    storeId: store.id,
    theme: site.theme,
    chrome: site.chrome,
    pages: site.pages.filter((p) => pages.includes(p.type)),
  });

  const stores = JSON.parse(await readFile(STORES_FILE, 'utf8')) as unknown[];
  stores.push(store);
  await writeFile(STORES_FILE, `${JSON.stringify(stores, null, 2)}\n`);

  return { storeId: store.id, generatedBy: site.generatedBy, warnings: site.warnings };
}
