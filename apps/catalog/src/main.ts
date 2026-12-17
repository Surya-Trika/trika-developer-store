import { createHash } from 'node:crypto';
import { z } from 'zod';
import { formatMoney, type CommerceAdapter, type Order } from '@trika/commerce-sdk';
import type { Section } from '@trika/page-schema';
import {
  bus,
  cached,
  cmsContext,
  cmsFor,
  createService,
  emit,
  forgetStoreConfig,
  HttpError,
  kv,
  requireStoreConfig,
  startService,
  TOPICS,
} from '@trika/backend-core';
import { adapterFor, CACHEABLE, CALLABLE, forgetAdapter, OPTIONAL, statusForAdapterError, type CallableMethod } from './adapters';
import { orders, ordersBackend } from './orders';
import { resolveSections, type RouteMatch } from './resolve';

/**
 * Catalog service: talks to each store's commerce platform (products,
 * categories, carts, orders, shopper accounts) and its content CMS. Catalog
 * reads are cached in Redis per store; carts and orders never are. Orders
 * the platform does not keep itself (built-in OMS) are stored per store in
 * Postgres, see orders.ts.
 */
const app = createService('catalog');

const StoreParams = z.object({ storeId: z.string().min(1).max(80) });
const CATALOG_TTL_SECONDS = 120;
const cachePrefix = (storeId: string) => `catalog:${storeId}:`;
/** Placeholder the storefront swaps for the real cart id (hostedCheckoutUrl is synchronous). */
const CART_ID_TOKEN = '__CART_ID__';

/** Runs an adapter call and turns its failures into HTTP errors that keep the error's name. */
async function adapterCall<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    const name = (error as Error).name || 'Error';
    throw new HttpError(statusForAdapterError(name), (error as Error).message, name);
  }
}

async function adapterOrThrow(storeId: string): Promise<CommerceAdapter> {
  return adapterCall(() => adapterFor(storeId));
}

/**
 * What the platform is and supports. A store whose adapter cannot be built
 * (missing or wrong settings) gets 409 with the reason, so the storefront can
 * show the connect form.
 */
app.get('/stores/:storeId/adapter', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await requireStoreConfig(storeId);
  const adapter = await adapterOrThrow(storeId);
  return {
    info: adapter.info,
    supports: Object.fromEntries(OPTIONAL.map((m) => [m, typeof adapter[m] === 'function'])),
    hostedCheckoutUrlTemplate: adapter.hostedCheckoutUrl ? adapter.hostedCheckoutUrl(CART_ID_TOKEN) : null,
    cartIdToken: CART_ID_TOKEN,
    hasCms: Boolean(cmsFor(store)),
  };
});

/** Calls one adapter method: { args: [...] } in, the method's result out. */
app.post('/stores/:storeId/call/:method', async (request) => {
  const { storeId, method } = z
    .object({ storeId: z.string().min(1).max(80), method: z.enum(CALLABLE) })
    .parse(request.params);
  const { args } = z.object({ args: z.array(z.unknown()).max(4).default([]) }).parse(request.body ?? {});
  const adapter = await adapterOrThrow(storeId);
  const fn = adapter[method as CallableMethod] as ((...a: unknown[]) => Promise<unknown>) | undefined;
  if (typeof fn !== 'function') {
    throw new HttpError(501, `${method} is not supported by the ${adapter.info.id} adapter`, 'NotSupportedError');
  }

  // Built-in OMS (the adapter places orders itself): orders are read from the
  // catalog's own order store, which is per store and survives restarts.
  const builtInOms = typeof adapter.placeOrder === 'function';
  if (builtInOms && method === 'getOrder') return { result: await orders().get(storeId, String(args[0] ?? '')) };
  if (builtInOms && method === 'listOrders') return { result: await orders().list(storeId) };

  const run = () => adapterCall(() => fn.apply(adapter, args));
  let result: unknown;
  if (CACHEABLE.has(method)) {
    const hash = createHash('sha1').update(JSON.stringify(args)).digest('hex');
    result = await cached(`${cachePrefix(storeId)}${method}:${hash}`, CATALOG_TTL_SECONDS, run);
  } else {
    result = await run();
  }

  if (method === 'placeOrder' && result && typeof result === 'object') {
    let order: Order;
    try {
      order = await orders().save(storeId, result as Order);
    } catch (error) {
      request.log.error({ err: error, storeId, orderId: (result as Order).id }, 'order could not be saved');
      throw new HttpError(503, 'The order could not be saved. Please try again.');
    }
    result = order;
    await emit(TOPICS.orders, { type: 'order.placed', storeId, orderId: order.id, number: order.number, total: order.total.amount, currency: order.total.currency }, storeId);
  }
  // JSON has no undefined: methods that return nothing reply null.
  return { result: result ?? null };
});

/**
 * Fetches the data every section is bound to (products, cart, CMS content)
 * in one call, so a page render is one round trip instead of one per section.
 */
app.post('/stores/:storeId/sections/resolve', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const body = z
    .object({
      sections: z.array(z.custom<Section>((v) => Boolean(v && typeof v === 'object'))).max(200),
      match: z.object({ categorySlug: z.string().optional(), productSlug: z.string().optional() }).nullable().default(null),
      params: z.record(z.string(), z.string().optional()).default({}),
      cartId: z.string().optional(),
    })
    .parse(request.body);
  const store = await requireStoreConfig(storeId);
  const adapter = await adapterOrThrow(storeId);
  // Only the slugs are used when resolving data; the page itself stays in the storefront.
  const match = body.match ? ({ ...body.match } as RouteMatch) : null;
  return resolveSections(body.sections, adapter, match, body.params, body.cartId, cmsFor(store));
});

/** CMS wording (labels) and allowed script hosts for the store's render context. */
app.get('/stores/:storeId/content/context', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await requireStoreConfig(storeId);
  return cmsContext(store);
});

/** What the Kibo CMS serves this store right now, for the builder's Kibo tab. */
app.get('/stores/:storeId/content/status', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const store = await requireStoreConfig(storeId);
  const cms = cmsFor(store);
  if (!cms) return { ok: false, lines: ['Not configured: set WEBINY_READ_API_URL, WEBINY_API_SECRET and WEBINY_API_TENANT in .env.local.'] };
  try {
    const [promo, footer] = await Promise.all([cms.getPromoBar(), cms.getFooter()]);
    return {
      ok: true,
      lines: [
        promo ? `Promo bar: "${promo.text ?? promo.phoneLabel ?? 'on'}" · ${promo.links.length + promo.utilityLinks.length} links` : 'Promo bar: none published (or hidden)',
        footer ? `Footer: ${footer.linkGroups.length} link columns · ${footer.socialLinks.length} social links` : 'Footer: none published',
        'Category banners: shown on listing pages whose category code matches a CMS entry',
      ],
    };
  } catch (error) {
    return { ok: false, lines: [`Could not reach Kibo CMS: ${(error as Error).message.slice(0, 160)}`] };
  }
});

/** Live search suggestions for the storefront's search box. */
app.get('/stores/:storeId/search/suggest', async (request) => {
  const { storeId } = StoreParams.parse(request.params);
  const { q } = z.object({ q: z.string().trim().max(100).default('') }).parse(request.query);
  if (!q) return { items: [], total: 0 };
  try {
    const adapter = await adapterFor(storeId);
    const query = { text: q, pageSize: 6 };
    const hash = createHash('sha1').update(JSON.stringify([query])).digest('hex');
    const list = await cached(`${cachePrefix(storeId)}listProducts:${hash}`, CATALOG_TTL_SECONDS, () => adapter.listProducts(query));
    return {
      total: list.total,
      items: list.items.map((p) => ({ id: p.id, slug: p.slug, name: p.name, brand: p.brand, price: formatMoney(p.price), image: p.images[0]?.url })),
    };
  } catch {
    return { items: [], total: 0 };
  }
});

/* ---- Events: a store's account or existence changed, so its cached catalog is stale ---- */

async function startConsumers() {
  await bus('catalog').subscribe('catalog', [TOPICS.stores], async (_topic, event) => {
    if (event.type !== 'store.connected' && event.type !== 'store.deleted' && event.type !== 'store.created') return;
    forgetAdapter(event.storeId);
    await forgetStoreConfig(event.storeId);
    await kv().delPrefix(cachePrefix(event.storeId)).catch(() => undefined);
    if (event.type === 'store.deleted') await orders().deleteStore(event.storeId);
  });
}

await startService(app, 'catalog', async () => {
  await bus().close();
  await kv().close();
});
app.log.info(`orders are kept in ${ordersBackend()}`);
startConsumers().catch((error) => app.log.error(`catalog consumers could not start: ${(error as Error).message}`));
