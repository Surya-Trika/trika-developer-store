import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCustomAdapter } from './custom-adapter';

test('searchspring dummy provider: catalog, cart and order', async () => {
  const a = createCustomAdapter({ CUSTOM_PROVIDER: 'searchspring' });
  await a.ping?.();
  const cats = await a.listCategories();
  assert.ok(cats.some((c) => c.slug === 'outdoor-jackets' && c.parentId === 'outdoor'));
  const jackets = await a.listProducts({ categorySlug: 'outdoor-jackets' });
  assert.equal(jackets.total, 2);
  const sale = await a.listProducts({ collection: 'sale', sort: 'price-asc' });
  assert.ok(sale.items.length > 0 && sale.items[0].price.amount <= sale.items[sale.items.length - 1].price.amount);
  assert.equal((await a.listProducts({ text: 'pack' })).total, 2);
  const p = await a.getProduct('alpine-shell-jacket');
  assert.ok(p?.listPrice);
  const cart = await a.createCart();
  const filled = await a.addToCart(cart.id, p.defaultVariantId, 2);
  assert.equal(filled.subtotal.amount, 378);
  const order = await a.placeOrder!(cart.id, { email: 'x@example.com', paymentMethod: 'card', shippingAddress: { name: 'A', line1: '1', city: 'C', postalCode: '1', country: 'IN' } });
  assert.equal(order.total.amount, 378);
  assert.equal((await a.listOrders!())[0].id, order.id);
});

test('rest provider requires an API URL; unavailable providers are refused', () => {
  assert.throws(() => createCustomAdapter({ CUSTOM_PROVIDER: 'rest' }), /API Base URL/);
  assert.throws(() => createCustomAdapter({ CUSTOM_PROVIDER: 'algolia' }), /not available/);
  assert.doesNotThrow(() => createCustomAdapter({}));
});
