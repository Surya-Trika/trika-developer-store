import proxy from '@fastify/http-proxy';
import { createService, env, INTERNAL_TOKEN_HEADER, SERVICES, startService, type ServiceName } from '@trika/backend-core';

/**
 * API gateway: the one address the storefront calls. /identity/*, /catalog/*,
 * /cms/*, /studio/* and /deployer/* go to the matching service with the prefix removed.
 * Internal routes are never exposed, and when GATEWAY_API_KEY is set every
 * call must carry it in x-api-key.
 */
const app = createService('gateway');
const ROUTED: Exclude<ServiceName, 'gateway'>[] = ['identity', 'catalog', 'cms', 'studio', 'deployer'];
const apiKey = env('GATEWAY_API_KEY');
const internalToken = env('INTERNAL_API_TOKEN');

app.addHook('onRequest', async (request, reply) => {
  if (request.url === '/health' || request.url.startsWith('/health/') || request.url.startsWith('/health?')) return;
  if (/^\/[^/]+\/internal(\/|$)/.test(request.url)) {
    await reply.code(404).send({ error: 'Not found' });
    return;
  }
  if (apiKey && request.headers['x-api-key'] !== apiKey) {
    await reply.code(401).send({ error: 'Missing or wrong API key' });
  }
});

for (const service of ROUTED) {
  await app.register(proxy, {
    upstream: SERVICES[service].url(),
    prefix: `/${service}`,
    rewritePrefix: '',
    http2: false,
    replyOptions: {
      rewriteRequestHeaders: (_request, headers) => {
        const next = { ...headers };
        delete next['x-api-key'];
        if (internalToken) next[INTERNAL_TOKEN_HEADER] = internalToken;
        return next;
      },
    },
  });
}

/** Health of the gateway and every service behind it. 503 when any is down. */
app.get('/health/services', async (_request, reply) => {
  const results = await Promise.all(
    ROUTED.map(async (service) => {
      try {
        const res = await fetch(`${SERVICES[service].url()}/health`, { signal: AbortSignal.timeout(2000) });
        return [service, res.ok ? 'up' : `http ${res.status}`] as const;
      } catch (error) {
        return [service, `down (${(error as Error).message})`] as const;
      }
    }),
  );
  const services = Object.fromEntries(results);
  const ok = results.every(([, status]) => status === 'up');
  return reply.code(ok ? 200 : 503).send({ ok, services });
});

await startService(app, 'gateway');
