import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { componentRegistry } from '@trika/components';
import { SiteVersionSchema, validatePage, validateSections, type SiteVersion, type StoreConfig } from '@trika/page-schema';
import { applySelection, getTemplate } from '@trika/templates';
import { DATA_DIR, withCmsSections } from '@trika/backend-core';

/**
 * Page store: every publish writes a new numbered version of the whole site
 * (theme, header/footer, pages). The highest version is live; rollback
 * publishes a copy of an older version. File-based for now; the interface
 * is small so it can move to a database later.
 */
const ROOT = path.join(DATA_DIR, 'sites');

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

/** Creates version 1 from the store's template, with the store's page and layout selection applied. */
async function seedFromTemplate(store: StoreConfig): Promise<SiteVersion> {
  const template = getTemplate(store.templateId);
  if (!template) throw new Error(`Template "${store.templateId}" not found for store "${store.id}"`);
  return publishSite({
    storeId: store.id,
    theme: template.theme,
    ...withCmsSections({ chrome: template.chrome, pages: applySelection(template, store) }, store),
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

/* ---- Drafts: the page builder edits a draft; publishing turns it into a new version ---- */

export type SiteDraft = Omit<SiteVersion, 'version' | 'publishedAt'> & { basedOn: number; updatedAt: string };

const draftPath = (storeId: string) => path.join(dirFor(storeId), 'draft.json');

/** The store's draft, or a fresh one copied from the live version. */
export async function getDraft(store: StoreConfig): Promise<{ draft: SiteDraft; exists: boolean }> {
  try {
    const raw = JSON.parse(await readFile(draftPath(store.id), 'utf8')) as SiteDraft;
    const parsed = SiteVersionSchema.omit({ version: true, publishedAt: true }).parse(raw);
    return { draft: { ...parsed, basedOn: raw.basedOn, updatedAt: raw.updatedAt }, exists: true };
  } catch {
    const live = await getPublishedSite(store);
    return {
      draft: { storeId: live.storeId, theme: live.theme, chrome: live.chrome, pages: live.pages, basedOn: live.version, updatedAt: live.publishedAt },
      exists: false,
    };
  }
}

/** Saves the draft after checking every section against the component registry. */
export async function saveDraft(draft: SiteDraft): Promise<void> {
  assertValid(draft);
  await mkdir(dirFor(draft.storeId), { recursive: true });
  await writeFile(draftPath(draft.storeId), JSON.stringify({ ...draft, updatedAt: new Date().toISOString() }, null, 2));
}

export async function discardDraft(storeId: string): Promise<void> {
  await rm(draftPath(storeId), { force: true });
}

/** Publishes the draft as the next version and removes it. */
export async function publishDraft(store: StoreConfig): Promise<SiteVersion> {
  const { draft, exists } = await getDraft(store);
  if (!exists) throw new Error('There are no unpublished changes');
  const published = await publishSite({ storeId: draft.storeId, theme: draft.theme, chrome: draft.chrome, pages: draft.pages });
  await discardDraft(store.id);
  return published;
}

/** The site to render: the draft when previewing (falls back to live), otherwise the live version. */
export async function getSiteForRequest(store: StoreConfig, preview: boolean): Promise<SiteVersion> {
  const live = await getPublishedSite(store);
  if (!preview) return live;
  const { draft, exists } = await getDraft(store);
  return exists ? { ...live, theme: draft.theme, chrome: draft.chrome, pages: draft.pages } : live;
}

export interface VersionInfo {
  version: number;
  publishedAt: string;
}

export async function listVersionInfo(storeId: string): Promise<VersionInfo[]> {
  const versions = await versionsOf(storeId);
  const infos = await Promise.all(
    versions.map(async (v) => {
      const site = await readVersion(storeId, v);
      return { version: v, publishedAt: site.publishedAt };
    }),
  );
  return infos.reverse();
}
