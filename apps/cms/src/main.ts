import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { SiteVersionSchema, StoreConfigSchema, type SiteVersion } from '@trika/page-schema';
import {
  badRequest,
  bus,
  cached,
  createService,
  DATA_DIR,
  emit,
  forgetStoreConfig,
  kv,
  requireStoreConfig,
  startService,
  TOPICS,
} from '@trika/backend-core';
import { applyEdit } from './editor';
import { discardDraft, getDraft, getPublishedSite, getSiteForRequest, listVersionInfo, publishDraft, publishSite, rollback } from './site-store';

/**
 * CMS service: owns every store's site (numbered published versions plus one
 * draft) and the page-builder edits. Live sites are cached in Redis and the
 * cache is cleared on every publish.
 */
const app = createService('cms');

const StoreParams = z.object({ storeId: z.string().min(1).max(80) });
const liveKey = (storeId: string) => `cms:site:${storeId}:live`;
const LIVE_TTL_SECONDS = 600;

async function published(storeId: string, version: number) {
  await kv().del(liveKey(storeId)).catch(() => undefined);
  await emit(TOPICS.sites, { type: 'site.published', storeId, version }, storeId);
}

/** The site to render: live (cached) or, with ?preview=1, the draft over the live version. */
app.get('/stores/:storeId/site', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { preview } = z.object({ preview: z.string().optional() }).parse(request.query);
  const store = await requireStoreConfig(storeId);
  if (preview === '1') return getSiteForRequest(store, true);
  return cached(liveKey(storeId), LIVE_TTL_SECONDS, () => getPublishedSite(store));
});

/** Everything the page builder shows: the draft, the live version number and the version history. */
app.get('/stores/:storeId/builder', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await requireStoreConfig(storeId);
  const [{ draft, exists }, live, versions] = await Promise.all([getDraft(store), getPublishedSite(store), listVersionInfo(storeId)]);
  return { draft, exists, liveVersion: live.version, versions };
});

app.post('/stores/:storeId/edits', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const body = z
    .object({
      op: z.enum(['move', 'remove', 'add', 'update', 'theme', 'add-cms-sections', 'add-page', 'remove-page']),
      page: z.string().default('home'),
      fields: z.array(z.tuple([z.string(), z.string()])).default([]),
    })
    .parse(request.body);
  const store = await requireStoreConfig(storeId);
  return applyEdit(store, body.op, body.page, body.fields);
});

app.post('/stores/:storeId/publish', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await requireStoreConfig(storeId);
  let version: number;
  try {
    ({ version } = await publishDraft(store));
  } catch (error) {
    throw badRequest((error as Error).message);
  }
  await published(storeId, version);
  return { version };
});

app.delete('/stores/:storeId/draft', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  await discardDraft(storeId);
  return { ok: true };
});

app.post('/stores/:storeId/rollback', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { version } = z.object({ version: z.number().int().positive() }).parse(request.body);
  await discardDraft(storeId);
  const restored = await rollback(storeId, version);
  await published(storeId, restored.version);
  return { version: restored.version };
});

/** Internal: version 1 of a new store, written by the studio worker. */
app.post('/internal/stores/:storeId/seed', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const body = z
    .object({ store: StoreConfigSchema, site: SiteVersionSchema.omit({ storeId: true, version: true, publishedAt: true }) })
    .parse(request.body);
  const site = await publishSite({ storeId, ...body.site });
  await published(storeId, site.version);
  return { version: site.version };
});

/* ---- Events from other services ---- */

const siteDir = (storeId: string) => path.join(DATA_DIR, 'sites', storeId.replace(/[^a-z0-9-]/g, ''));

/** Keeps the logo and footer text in step with the store's new name, in the draft and every version. */
/** Returns the live version number, or null when the store has no published version yet. */
async function renameInSiteFiles(storeId: string, oldName: string, newName: string): Promise<number | null> {
  let files: string[];
  try {
    files = await readdir(siteDir(storeId));
  } catch {
    return null; // No site files yet.
  }
  for (const f of files.filter((x) => x === 'draft.json' || /^v\d+\.json$/.test(x))) {
    const p = path.join(siteDir(storeId), f);
    const doc = JSON.parse(await readFile(p, 'utf8')) as Pick<SiteVersion, 'chrome'>;
    const hdr = doc.chrome?.header?.find((s) => s.component === 'site-header');
    if (hdr && typeof hdr.props['logo'] === 'string' && hdr.props['logo'].toUpperCase() === oldName.toUpperCase().slice(0, 24)) {
      hdr.props['logo'] = newName.toUpperCase().slice(0, 24);
    }
    const ftr = doc.chrome?.footer?.find((s) => s.component === 'site-footer');
    if (ftr && typeof ftr.props['note'] === 'string' && ftr.props['note'].startsWith('©')) {
      ftr.props['note'] = `© ${newName}`;
    }
    await writeFile(p, `${JSON.stringify(doc, null, 2)}\n`);
  }
  const versions = files.map((f) => /^v(\d+)\.json$/.exec(f)?.[1]).filter(Boolean).map(Number);
  return versions.length ? Math.max(...versions) : null;
}

async function startConsumers() {
  await bus('cms').subscribe('cms', [TOPICS.stores], async (_topic, event) => {
    switch (event.type) {
      case 'store.renamed': {
        const live = await renameInSiteFiles(event.storeId, event.oldName, event.newName);
        // The live site's text changed, so anything built from it (the tenant container) rebuilds.
        if (live !== null) await published(event.storeId, live);
        break;
      }
      case 'store.deleted':
        if (event.storeId.replace(/[^a-z0-9-]/g, '')) await rm(siteDir(event.storeId), { recursive: true, force: true });
        break;
      default:
        return;
    }
    await kv().del(liveKey(event.storeId)).catch(() => undefined);
    await forgetStoreConfig(event.storeId);
  });
}

await startService(app, 'cms', async () => {
  await bus().close();
  await kv().close();
});
startConsumers().catch((error) => app.log.error(`cms consumers could not start: ${(error as Error).message}`));
