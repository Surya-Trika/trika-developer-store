import { z } from 'zod';
import { LayoutSchema, PageTypeSchema, PaymentMethodSchema, SitePurposeSchema, type SiteVersion } from '@trika/page-schema';
import { DEFAULT_VTEX_ACCOUNT } from '@trika/adapter-vtex';
import {
  adapters,
  badRequest,
  bus,
  createService,
  env,
  kv,
  notFound,
  serviceClient,
  startService,
  TOPICS,
} from '@trika/backend-core';
import { buildDddStorefrontZip } from './export-ddd';
import {
  adapterSettingsFor,
  deleteStore,
  getStore,
  getStoreOwner,
  isBuiltInDemoStore,
  listStores,
  markStoreConnected,
  renameStore,
  resolveStore,
  updateStorePackages,
} from './registry';
import { loadStoreSecrets, saveStoreSecrets } from './secrets';
import { queueStoreCreation, readGeneration, runStoreGeneration, stackOptions, testConnection } from './setup';

/**
 * Studio service: owns store configs, their encrypted connection settings,
 * store creation (AI generation runs as a Kafka job) and the code export.
 */
const app = createService('studio');

const StoreParams = z.object({ storeId: z.string().min(1).max(80) });
/** Shown instead of a saved secret. */
const MASKED = '••••••••';

/* ---- Stores ---- */

app.get('/stores', async (request) => {
  const { userCreated } = z.object({ userCreated: z.string().optional() }).parse(request.query);
  const stores = await listStores();
  return userCreated ? stores.filter((s) => !isBuiltInDemoStore(s.id)) : stores;
});

/** The store for a storefront request: explicit id, then hostname, then DEFAULT_STORE_ID. */
app.get('/stores/resolve', async (request) => {
  const { id, host } = z.object({ id: z.string().optional(), host: z.string().optional() }).parse(request.query);
  return { store: await resolveStore(id || null, host || null) };
});

app.get('/stores/:storeId', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await getStore(storeId);
  if (!store) throw notFound(`Store "${storeId}" not found`);
  return store;
});

const CreateStoreBody = z.object({
  brandName: z.string().trim().min(2).max(40),
  logo: z.string().trim().max(40).optional(),
  logoUrl: z.string().trim().max(250_000).optional(),
  description: z.string().trim().min(10).max(1000),
  purpose: SitePurposeSchema,
  stack: z.string().min(1),
  packages: z.array(z.string()).default([]),
  credentials: z.record(z.string(), z.string()).default({}),
  pages: z.array(PageTypeSchema),
  contentPages: z.array(z.enum(['about', 'contact', 'faq'])),
  layout: z.object({ plp: LayoutSchema, columns: z.number().int().min(2).max(4) }),
  payments: z.array(PaymentMethodSchema),
  templateId: z.string().min(1),
  ai: z.enum(['auto', 'gemini', 'claude', 'ollama', 'none']),
  ownerEmail: z.string().email().optional(),
});

/** Checks the input and the platform connection, then queues the AI generation. 202: poll /generation. */
/** Who may manage the store (the storefront checks it before every Studio page and action). */
app.get('/stores/:storeId/owner', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  if (!(await getStore(storeId))) throw notFound(`Store "${storeId}" not found`);
  return { ownerEmail: await getStoreOwner(storeId), demo: isBuiltInDemoStore(storeId) };
});

app.post('/stores', async (request, reply) => {
  const input = CreateStoreBody.parse(request.body);
  const queued = await queueStoreCreation(input);
  return reply.code(202).send(queued);
});

app.get('/stores/:storeId/generation', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const generation = await readGeneration(storeId);
  if (!generation) throw notFound('No generation for this store');
  return generation;
});

app.patch('/stores/:storeId', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { name } = z.object({ name: z.string().trim().min(2).max(40) }).parse(request.body);
  if (!(await renameStore(storeId, name))) throw badRequest('This store cannot be renamed');
  return { ok: true };
});

app.put('/stores/:storeId/packages', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { packages } = z.object({ packages: z.array(z.string().min(1).max(64)).max(30) }).parse(request.body);
  if (!(await updateStorePackages(storeId, packages))) throw notFound('Store not found');
  return { ok: true };
});

app.delete('/stores/:storeId', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  return { removed: await deleteStore(storeId) };
});

/* ---- Platform account ---- */

/**
 * Tests and saves the store's own platform account. Secrets are never sent
 * back to the browser, so a blank secret means "keep the saved one", but only
 * while every other setting (hosts, client id) is unchanged.
 */
app.post('/stores/:storeId/connect', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { adapterId, credentials: typed } = z
    .object({ adapterId: z.string().min(1), credentials: z.record(z.string(), z.string()) })
    .parse(request.body);
  const info = adapters.list().find((a) => a.id === adapterId);
  if (!info) throw badRequest(`Unknown platform "${adapterId}"`);

  // The masked value the account view hands out counts as blank ("keep the saved secret").
  const credentials = Object.fromEntries(
    info.settings.map((s) => {
      const value = (typed[s.key] ?? '').trim();
      return [s.key, value === MASKED ? '' : value];
    }),
  );
  const saved = await loadStoreSecrets(storeId).catch(() => ({}) as Record<string, string>);
  const sameAccount = info.settings.filter((s) => !s.secret).every((s) => (credentials[s.key] ?? '') === (saved[s.key] ?? ''));
  for (const s of info.settings) {
    if (s.secret && !credentials[s.key] && saved[s.key] && sameAccount) credentials[s.key] = saved[s.key] as string;
  }
  const nonEmpty = Object.fromEntries(Object.entries(credentials).filter(([, v]) => Boolean(v)));

  try {
    await testConnection(adapterId, credentials);
  } catch (error) {
    throw badRequest((error as Error).message);
  }
  await saveStoreSecrets(storeId, nonEmpty);
  await markStoreConnected(storeId);
  return { ok: true, label: info.label };
});

/** Forgets the store's own account, so it uses the server's (VTEX: the default demo account). */
app.post('/stores/:storeId/reset-account', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { adapterId } = z.object({ adapterId: z.string().min(1) }).parse(request.body);
  const info = adapters.list().find((a) => a.id === adapterId);
  if (!info) throw badRequest(`Unknown platform "${adapterId}"`);
  await saveStoreSecrets(storeId, {});
  await bus()
    .publish(TOPICS.stores, { type: 'store.connected', storeId }, storeId)
    .catch((error) => request.log.warn(`store.connected not published: ${(error as Error).message}`));
  return { ok: true, label: info.label };
});

/**
 * The store's saved account for the builder's account tabs. Secret values are
 * masked: the browser only learns that one is saved.
 */
app.get('/stores/:storeId/account', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await getStore(storeId);
  if (!store) throw notFound(`Store "${storeId}" not found`);
  const saved = await loadStoreSecrets(storeId).catch(() => ({}) as Record<string, string>);
  const info = adapters.list().find((a) => a.id === store.stack.adapter);
  const secretKeys = new Set((info?.settings ?? []).filter((s) => s.secret).map((s) => s.key));
  const values = Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, secretKeys.has(k) && v ? MASKED : v]));
  return {
    values,
    env: { VTEX_ACCOUNT: env('VTEX_ACCOUNT') ?? null, KIBO_API_HOST: env('KIBO_API_HOST') ?? null },
    defaultVtexAccount: DEFAULT_VTEX_ACCOUNT,
  };
});

/* ---- Export ---- */

app.get('/stores/:storeId/export', async (request, reply) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await getStore(storeId);
  if (!store) throw notFound(`Store "${storeId}" not found`);
  // The zip never carries the store's platform credentials (see buildDddStorefrontZip).
  const site = await serviceClient('cms').get<SiteVersion>(`/stores/${storeId}/site`);
  const bytes = await buildDddStorefrontZip(store, site);
  return reply
    .header('content-type', 'application/zip')
    .header('content-disposition', `attachment; filename="${store.id}-ddd-storefront.zip"`)
    .header('cache-control', 'no-store')
    // The deployer tags the tenant image with the site version the zip was built from.
    .header('x-site-version', String(site.version))
    .send(Buffer.from(bytes));
});

/* ---- Wizard options ---- */

app.get('/setup/options', async () => ({
  stacks: stackOptions(),
  adapters: adapters.list(),
  ai: {
    gemini: { ready: Boolean(env('GEMINI_API_KEY')), model: env('GEMINI_MODEL', 'gemini-3.8-flash') },
    claude: { ready: Boolean(env('ANTHROPIC_API_KEY')), model: env('ANTHROPIC_MODEL', 'claude-sonnet-4-20250514') },
    ollamaModel: env('OLLAMA_MODEL', 'llama3.2'),
  },
}));

/* ---- Internal (blocked by the gateway) ---- */

app.get('/internal/stores/:storeId/adapter-settings', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await getStore(storeId);
  if (!store) throw notFound(`Store "${storeId}" not found`);
  return { adapter: store.stack.adapter, settings: await adapterSettingsFor(store) };
});

/* ---- Worker: AI generation jobs ---- */

async function startWorker() {
  await bus('studio').subscribe('studio-worker', [TOPICS.studioJobs], async (_topic, message, heartbeat) => {
    if (message.type !== 'studio.generate-site') return;
    await runStoreGeneration(message.storeId, message.input, heartbeat);
  });
}

await startService(app, 'studio', async () => {
  await bus().close();
  await kv().close();
});
// The generation worker runs in this process. Set STUDIO_WORKER=off on API-only replicas
// and run more worker copies (same consumer group) to generate several stores at once.
if (env('STUDIO_WORKER', 'on') !== 'off') {
  startWorker().catch((error) => app.log.error(`Studio worker could not start: ${(error as Error).message}`));
}
