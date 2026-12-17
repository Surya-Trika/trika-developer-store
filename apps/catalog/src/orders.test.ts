import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, describe, test } from 'node:test';
import type { Order } from '@trika/commerce-sdk';
import { db } from '@trika/backend-core';
import { memoryOrders, postgresOrders, type OrderStore } from './orders';

/**
 * The same behaviour is required of both order stores. Memory always runs;
 * Postgres runs when TEST_DATABASE_URL is set (CI sets it). Store ids are
 * random, so the Postgres run never touches real stores' orders.
 */
const TEST_DATABASE_URL = process.env['TEST_DATABASE_URL'];

const usd = (amount: number) => ({ amount, currency: 'USD' });

function order(overrides: Partial<Order> = {}): Order {
  return {
    id: randomUUID(),
    number: 'TDS-9999', // The adapter's own number: the store replaces it.
    status: 'placed',
    createdAt: new Date().toISOString(),
    email: 'shopper@example.com',
    shippingAddress: { name: 'Test', line1: '1 Test St', city: 'Testville', postalCode: '10001', country: 'US' },
    paymentMethod: 'card',
    lines: [],
    subtotal: usd(40),
    shipping: usd(5),
    total: usd(45),
    ...overrides,
  } as Order;
}

const at = (minutes: number) => new Date(Date.UTC(2026, 0, 1, 12, minutes)).toISOString();

function orderStoreContract(name: string, make: () => OrderStore) {
  describe(`order store: ${name}`, () => {
    const store = make();
    const storeA = `test-a-${randomUUID()}`;
    const storeB = `test-b-${randomUUID()}`;

    after(async () => {
      await store.deleteStore(storeA);
      await store.deleteStore(storeB);
    });

    test('numbers orders per store from 1001, keeping the adapter prefix', async () => {
      const first = await store.save(storeA, order({ createdAt: at(1) }));
      const second = await store.save(storeA, order({ createdAt: at(2) }));
      const otherStore = await store.save(storeB, order({ number: 'ORD-1', createdAt: at(3) }));
      assert.equal(first.number, 'TDS-1001');
      assert.equal(second.number, 'TDS-1002');
      assert.equal(otherStore.number, 'ORD-1001');
    });

    test('gives concurrent orders different numbers', async () => {
      const saved = await Promise.all(Array.from({ length: 5 }, (_, i) => store.save(storeA, order({ createdAt: at(10 + i) }))));
      const numbers = new Set(saved.map((o) => o.number));
      assert.equal(numbers.size, 5);
    });

    test('reads an order back with its stored number and contents', async () => {
      const saved = await store.save(storeA, order({ email: 'read@example.com', createdAt: at(20) }));
      const read = await store.get(storeA, saved.id);
      assert.deepEqual(read, saved);
    });

    test('keeps stores apart', async () => {
      const inB = await store.save(storeB, order({ createdAt: at(21) }));
      assert.equal(await store.get(storeA, inB.id), null);
      const listA = await store.list(storeA);
      assert.ok(listA.every((o) => o.id !== inB.id));
    });

    test('lists newest first, up to the limit', async () => {
      const list = await store.list(storeA);
      const times = list.map((o) => o.createdAt);
      assert.deepEqual(times, [...times].sort().reverse());
      assert.equal((await store.list(storeA, 2)).length, 2);
    });

    test('deleting a store removes its orders and restarts its numbering', async () => {
      const kept = await store.save(storeB, order({ createdAt: at(30) }));
      await store.deleteStore(storeA);
      assert.deepEqual(await store.list(storeA), []);
      assert.deepEqual(await store.get(storeB, kept.id), kept);
      assert.equal((await store.save(storeA, order())).number, 'TDS-1001');
    });
  });
}

orderStoreContract('memory', memoryOrders);

if (TEST_DATABASE_URL) {
  process.env['DATABASE_URL'] = TEST_DATABASE_URL;
  orderStoreContract('postgres', () => postgresOrders(db()!));
  after(async () => {
    await db()?.end();
  });
} else {
  test('order store: postgres', { skip: 'set TEST_DATABASE_URL to run against Postgres' }, () => undefined);
}
