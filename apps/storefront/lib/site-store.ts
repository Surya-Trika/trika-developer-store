import 'server-only';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentRegistry } from '@trika/components';
import { SiteVersionSchema, validatePage, validateSections, type SiteVersion, type StoreConfig } from '@trika/page-schema';
import { getTemplate } from '@trika/templates';

/**
 * Page store: every publish writes a new numbered version of the whole site
 * (theme, header/footer, pages). The highest version is live; rollback
 * publishes a copy of an older version. File-based for now; the interface
 * is small so it can move to a database later.
 */
const ROOT = path.join(process.cwd(), 'data', 'sites');

const dirFor = (storeId: string) => path.join(ROOT, storeId);

async function versionsOf(storeId: string): Promise<number[]> {
  try {
    const files = await readdir(dirFor(storeId));
    return files
      .map((f) => /^v(\d+)\.json$/.exec(f)?.[1])
      .filter((n): n is string => Boolean(n))
      .map(Number)
      .sort((a, b) => a - b);
  } catch {
    return [];
  }
}

async function readVersion(storeId: string, version: number): Promise<SiteVersion> {
  const raw = await readFile(path.join(dirFor(storeId), `v${version}.json`), 'utf8');
  return SiteVersionSchema.parse(JSON.parse(raw));
}

/** Validates every section against the component registry; throws with all problems found. */
function assertValid(site: Omit<SiteVersion, 'version' | 'publishedAt'>): void {
  const errors = [
    ...validateSections([...site.chrome.header, ...site.chrome.footer], componentRegistry),
    ...site.pages.flatMap((p) => validatePage(p, componentRegistry)),
  ];
  if (errors.length) throw new Error(`Site is not valid:\n${errors.join('\n')}`);
}

export async function publishSite(site: Omit<SiteVersion, 'version' | 'publishedAt'>): Promise<SiteVersion> {
  assertValid(site);
  const versions = await versionsOf(site.storeId);
  const next: SiteVersion = {
    ...site,
    version: (versions.at(-1) ?? 0) + 1,
    publishedAt: new Date().toISOString(),
  };
  await mkdir(dirFor(site.storeId), { recursive: true });
  await writeFile(path.join(dirFor(site.storeId), `v${next.version}.json`), JSON.stringify(next, null, 2));
  return next;
}

/** Creates version 1 from the store's template, keeping only the pages the store selected. */
async function seedFromTemplate(store: StoreConfig): Promise<SiteVersion> {
  const template = getTemplate(store.templateId);
  if (!template) throw new Error(`Template "${store.templateId}" not found for store "${store.id}"`);
  return publishSite({
    storeId: store.id,
    theme: template.theme,
    chrome: template.chrome,
    pages: template.pages.filter((p) => store.pages.includes(p.type)),
  });
}

/** The live site for a store; seeds it from the template on first request. */
export async function getPublishedSite(store: StoreConfig): Promise<SiteVersion> {
  const latest = (await versionsOf(store.id)).at(-1);
  return latest ? readVersion(store.id, latest) : seedFromTemplate(store);
}

export async function listVersions(storeId: string): Promise<number[]> {
  return versionsOf(storeId);
}

/** Restores an earlier version by publishing it again as the newest version. */
export async function rollback(storeId: string, version: number): Promise<SiteVersion> {
  const old = await readVersion(storeId, version);
  return publishSite({ storeId, theme: old.theme, chrome: old.chrome, pages: old.pages });
}
