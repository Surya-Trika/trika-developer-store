/**
 * A small client for the API gateway, as the storefront uses it.
 * GATEWAY_URL defaults to the local stack (`pnpm infra:up` + `pnpm dev:services`).
 */
export const GATEWAY_URL = (process.env['GATEWAY_URL'] ?? 'http://localhost:4000').replace(/\/$/, '');
const API_KEY = process.env['GATEWAY_API_KEY'];

export interface Reply<T = unknown> {
  status: number;
  body: T;
}

export async function call<T = any>(method: string, path: string, body?: unknown): Promise<Reply<T>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (API_KEY) headers['x-api-key'] = API_KEY;
  const res = await fetch(`${GATEWAY_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let parsed: unknown = text;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON (for example a zip): keep the text.
  }
  return { status: res.status, body: parsed as T };
}

export const get = <T = any>(path: string) => call<T>('GET', path);
export const post = <T = any>(path: string, body: unknown = {}) => call<T>('POST', path, body);
export const put = <T = any>(path: string, body: unknown) => call<T>('PUT', path, body);
export const patch = <T = any>(path: string, body: unknown) => call<T>('PATCH', path, body);
export const del = <T = any>(path: string) => call<T>('DELETE', path);

/** Fails the test with the reply when the status is not the expected one. */
export function expectStatus<T>(reply: Reply<T>, status: number, what: string): T {
  if (reply.status !== status) {
    throw new Error(`${what}: expected ${status}, got ${reply.status}: ${JSON.stringify(reply.body).slice(0, 500)}`);
  }
  return reply.body;
}

/** Polls until `check` returns a value (not undefined), for work done by Kafka consumers. */
export async function eventually<T>(what: string, check: () => Promise<T | undefined>, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value !== undefined) return value;
    } catch (error) {
      last = error;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out after ${timeoutMs / 1000}s waiting for ${what}${last ? `: ${(last as Error).message}` : ''}`);
}

/** Calls one catalog adapter method, as the storefront's remote adapter does. */
export async function catalog<T = any>(storeId: string, method: string, args: unknown[] = []): Promise<T> {
  const reply = await post<{ result: T }>(`/catalog/stores/${storeId}/call/${method}`, { args });
  return expectStatus(reply, 200, `catalog ${method} on ${storeId}`).result;
}

/**
 * Creates a store on the demo catalog through the Studio, and waits for the
 * studio worker (a Kafka job) to publish its first version. Names are unique
 * per run so a failed run never blocks the next one.
 */
export async function createDemoStore(label: string): Promise<{ storeId: string; name: string }> {
  const name = `E2E ${label} ${Math.random().toString(36).slice(2, 6)}`;
  const reply = await post<{ storeId: string }>('/studio/stores', {
    brandName: name,
    description: 'Throwaway store created by the services e2e suite',
    purpose: 'fashion',
    stack: 'mock',
    pages: ['home', 'plp', 'pdp', 'cart'],
    contentPages: [],
    layout: { plp: 'sidebar', columns: 3 },
    payments: ['card'],
    templateId: 'auto',
    ai: 'none',
    credentials: {},
  });
  const { storeId } = expectStatus(reply, 202, 'create store');
  await eventually(`store ${storeId} to be generated`, async () => {
    const { body } = await get<{ status: string; error?: string }>(`/studio/stores/${storeId}/generation`);
    if (body.status === 'failed') throw new Error(`generation failed: ${body.error}`);
    return body.status === 'ready' ? true : undefined;
  });
  return { storeId, name };
}

/** Best-effort cleanup for after() hooks. */
export async function deleteStoreQuietly(storeId: string | undefined): Promise<void> {
  if (storeId) await del(`/studio/stores/${storeId}`).catch(() => undefined);
}

export const shippingDetails = {
  email: 'e2e@example.com',
  paymentMethod: 'card',
  shippingAddress: { name: 'E2E Shopper', line1: '1 Test St', city: 'Testville', postalCode: '10001', country: 'US' },
};

/** Puts the first product in a new cart and places the order. */
export async function placeOrder(storeId: string): Promise<{ id: string; number: string; total: { amount: number } }> {
  const list = await catalog<{ items: { defaultVariantId: string }[] }>(storeId, 'listProducts', [{}]);
  const cart = await catalog<{ id: string }>(storeId, 'createCart');
  await catalog(storeId, 'addToCart', [cart.id, list.items[0]!.defaultVariantId, 1]);
  return catalog(storeId, 'placeOrder', [cart.id, shippingDetails]);
}
