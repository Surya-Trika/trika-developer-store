import { z } from 'zod';
import { bus, createService, kv, notFound, serviceClient, startService, TOPICS } from '@trika/backend-core';
import { config, defaultHost, publicUrl } from './config';
import { isDemoStore, getStore, liveSiteVersion, runningTenants, upToDate } from './deploy';
import { dockerAvailable, ensureNetwork } from './docker';
import { checkDns, dnsInstructions, domains, normaliseDomain } from './domains';
import { enqueue, queueSnapshot, setQueueLogger } from './queue';
import { readState } from './state';

/**
 * Deployer service: one Docker container per tenant, rebuilt whenever the
 * tenant publishes, routed by Traefik on <store>.<TENANT_BASE_DOMAIN> and the
 * tenant's own verified domains.
 *
 *   site.published  -> rebuild and swap (zero downtime: the old container serves until the new one is healthy)
 *   store.connected -> new container with the new platform settings (same image)
 *   store.deleted   -> containers, images and domains removed
 */
const app = createService('deployer');
setQueueLogger(app.log);

const StoreParams = z.object({ storeId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/, 'Invalid store id') });
let dockerReady = false;

async function requireStore(storeId: string) {
  const store = await getStore(storeId);
  if (!store) throw notFound(`Store "${storeId}" not found`);
  return store;
}

/** Everything the Studio's Hosting page shows. */
async function tenantView(storeId: string) {
  const [state, own, live] = await Promise.all([readState(storeId), domains().list(storeId), liveSiteVersion(storeId)]);
  const queue = queueSnapshot();
  return {
    storeId,
    enabled: config.workerEnabled && dockerReady && (!isDemoStore(storeId) || config.deployDemoStores),
    dockerReady,
    workerEnabled: config.workerEnabled,
    liveSiteVersion: live,
    queued: queue.waiting.includes(storeId),
    state,
    defaultUrl: publicUrl(defaultHost(storeId)),
    domains: own.map((d) => ({ ...d, url: publicUrl(d.domain), dns: dnsInstructions(d.domain) })),
    tls: config.tls,
  };
}

app.get('/tenants/:storeId', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  await requireStore(storeId);
  return tenantView(storeId);
});

/** Redeploy now. rebuild: build the image again even if the live version already has one. */
app.post('/tenants/:storeId/deploy', async (request, reply) => {
  const { storeId } = StoreParams.parse(request.params);
  const { rebuild } = z.object({ rebuild: z.boolean().default(true) }).parse(request.body ?? {});
  await requireStore(storeId);
  enqueue(storeId, rebuild ? { kind: 'deploy', reason: 'Redeploy requested', rebuild: true } : { kind: 'restart', reason: 'Restart requested' });
  return reply.code(202).send(await tenantView(storeId));
});

app.post('/tenants/:storeId/domains', async (request, reply) => {
  const { storeId } = StoreParams.parse(request.params);
  const body = z.object({ domain: z.string().min(1).max(253) }).parse(request.body);
  await requireStore(storeId);
  const domain = normaliseDomain(body.domain);
  await domains().add(storeId, domain);
  const dns = await checkDns(domain);
  await domains().setVerified(domain, dns.ok, dns.reason);
  if (dns.ok) enqueue(storeId, { kind: 'restart', reason: `Domain ${domain} added` });
  return reply.code(201).send(await tenantView(storeId));
});

/** Checks the domain's DNS again (after the client has set it up). */
app.post('/tenants/:storeId/domains/:domain/verify', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const domain = normaliseDomain(z.object({ domain: z.string() }).parse(request.params).domain);
  const existing = await domains().get(domain);
  if (!existing || existing.storeId !== storeId) throw notFound(`${domain} is not a domain of this store`);
  const dns = await checkDns(domain);
  await domains().setVerified(domain, dns.ok, dns.reason);
  if (dns.ok !== existing.verified) enqueue(storeId, { kind: 'restart', reason: `Domain ${domain} ${dns.ok ? 'verified' : 'no longer points here'}` });
  return tenantView(storeId);
});

app.delete('/tenants/:storeId/domains/:domain', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const domain = normaliseDomain(z.object({ domain: z.string() }).parse(request.params).domain);
  const existing = await domains().get(domain);
  if (!(await domains().remove(storeId, domain))) throw notFound(`${domain} is not a domain of this store`);
  if (existing?.verified) enqueue(storeId, { kind: 'restart', reason: `Domain ${domain} removed` });
  return tenantView(storeId);
});

/* ---- Events and reconciliation ---- */

async function startConsumers() {
  await bus('deployer').subscribe('deployer', [TOPICS.sites, TOPICS.stores], async (_topic, event) => {
    switch (event.type) {
      case 'site.published':
        // Always rebuild: a rename re-publishes the same version number with new content.
        enqueue(event.storeId, { kind: 'deploy', reason: `Published v${event.version}`, rebuild: true });
        break;
      case 'store.connected':
        enqueue(event.storeId, { kind: 'restart', reason: 'Platform settings changed' });
        break;
      case 'store.deleted':
        enqueue(event.storeId, { kind: 'remove', reason: 'Store deleted' });
        break;
    }
  });
}

/** Catches up anything an event missed: stores not running their live version, and containers of deleted stores. */
async function reconcile() {
  const stores = await serviceClient('studio').get<{ id: string }[]>(`/stores${config.deployDemoStores ? '' : '?userCreated=1'}`);
  const running = await runningTenants();
  const known = new Set(stores.map((s) => s.id));
  for (const storeId of running.keys()) {
    if (!known.has(storeId) && !(isDemoStore(storeId) && !config.deployDemoStores)) enqueue(storeId, { kind: 'remove', reason: 'Store no longer exists' });
  }
  for (const { id } of stores) {
    try {
      if (!(await upToDate(id, running.get(id) ?? []))) enqueue(id, { kind: 'deploy', reason: 'Catching up' });
    } catch (error) {
      app.log.warn(`Could not check ${id}: ${(error as Error).message}`);
    }
  }
}

async function startWorker() {
  dockerReady = await dockerAvailable();
  if (!dockerReady) {
    app.log.warn('Docker is not reachable: tenants will not be deployed. Start Docker (or set DOCKER_HOST) and restart the deployer.');
    return;
  }
  await ensureNetwork(config.network);
  await startConsumers();
  const tick = () => reconcile().catch((error) => app.log.warn(`Reconcile failed: ${(error as Error).message}`));
  // The other services may still be starting: wait a little before the first pass.
  setTimeout(tick, 10_000).unref();
  setInterval(tick, config.reconcileEveryMs).unref();
}

await startService(app, 'deployer', async () => {
  await bus().close();
  await kv().close();
});
if (config.workerEnabled) {
  startWorker().catch((error) => app.log.error(`Deployer worker could not start: ${(error as Error).message}`));
} else {
  app.log.info('DEPLOYER_WORKER=off: the API answers, nothing is built or run.');
}
