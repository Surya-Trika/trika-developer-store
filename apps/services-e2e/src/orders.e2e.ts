import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { catalog, createDemoStore, deleteStoreQuietly, expectStatus, get, placeOrder } from './gateway';

describe('catalog: products, cart and orders', () => {
  let storeA: string | undefined;
  let storeB: string | undefined;

  before(async () => {
    [storeA, storeB] = (await Promise.all([createDemoStore('Orders A'), createDemoStore('Orders B')])).map((s) => s.storeId);
  });

  after(async () => {
    await Promise.all([deleteStoreQuietly(storeA), deleteStoreQuietly(storeB)]);
  });

  test('describes the store adapter', async () => {
    const info = expectStatus(await get(`/catalog/stores/${storeA}/adapter`), 200, 'adapter');
    assert.equal(info.info.id, 'mock');
    assert.equal(info.supports.placeOrder, true);
  });

  test('lists products and finds one by slug', async () => {
    const list = await catalog<{ items: { slug: string }[]; total: number }>(storeA!, 'listProducts', [{}]);
    assert.ok(list.items.length > 0 && list.total >= list.items.length);
    const product = await catalog<{ slug: string } | null>(storeA!, 'getProduct', [list.items[0]!.slug]);
    assert.equal(product?.slug, list.items[0]!.slug);
  });

  test('cart: add, change quantity, remove', async () => {
    const list = await catalog<{ items: { defaultVariantId: string }[] }>(storeA!, 'listProducts', [{}]);
    const cart = await catalog<{ id: string }>(storeA!, 'createCart');
    let current = await catalog<{ lines: { id: string; quantity: number }[]; itemCount: number }>(storeA!, 'addToCart', [cart.id, list.items[0]!.defaultVariantId, 2]);
    assert.equal(current.itemCount, 2);
    current = await catalog(storeA!, 'updateCartLine', [cart.id, current.lines[0]!.id, 3]);
    assert.equal(current.itemCount, 3);
    current = await catalog(storeA!, 'removeCartLine', [cart.id, current.lines[0]!.id]);
    assert.equal(current.itemCount, 0);
  });

  test('orders are numbered per store and kept apart', async () => {
    const a1 = await placeOrder(storeA!);
    const a2 = await placeOrder(storeA!);
    const b1 = await placeOrder(storeB!);
    assert.equal(a1.number, 'TDS-1001');
    assert.equal(a2.number, 'TDS-1002');
    assert.equal(b1.number, 'TDS-1001');

    const listA = await catalog<{ id: string }[]>(storeA!, 'listOrders');
    assert.deepEqual(listA.map((o) => o.id), [a2.id, a1.id]);
    assert.equal(await catalog(storeA!, 'getOrder', [b1.id]), null);
    assert.equal((await catalog<{ id: string }>(storeB!, 'getOrder', [b1.id])).id, b1.id);
  });

  test('placing an order empties the cart it came from', async () => {
    const list = await catalog<{ items: { defaultVariantId: string }[] }>(storeA!, 'listProducts', [{}]);
    const cart = await catalog<{ id: string }>(storeA!, 'createCart');
    await catalog(storeA!, 'addToCart', [cart.id, list.items[0]!.defaultVariantId, 1]);
    await catalog(storeA!, 'placeOrder', [cart.id, { email: 'e2e@example.com', paymentMethod: 'card', shippingAddress: { name: 'E2E', line1: '1 Test St', city: 'Testville', postalCode: '10001', country: 'US' } }]);
    assert.equal(await catalog(storeA!, 'getCart', [cart.id]), null);
  });

  test('methods outside the allow-list are refused', async () => {
    const reply = await get(`/catalog/stores/${storeA}/call/constructor`);
    assert.ok(reply.status >= 400 && reply.status < 500, String(reply.status));
  });
});
