import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { bus, emit, type BusMessage } from './bus';
import { TOPICS, type StoreEvent } from './events';

// Unit tests use the in-process bus; Kafka is covered by the services e2e suite.
delete process.env['KAFKA_BROKERS'];

/** Resolves with the next `count` messages a new subscriber receives on `topic`. */
function nextMessages(groupId: string, topic: (typeof TOPICS)[keyof typeof TOPICS], count: number): Promise<BusMessage[]> {
  const received: BusMessage[] = [];
  return new Promise((resolve) => {
    void bus().subscribe(groupId, [topic], async (_topic, message) => {
      received.push(message);
      if (received.length === count) resolve(received);
    });
  });
}

describe('bus (memory)', () => {
  test('uses the in-process bus when KAFKA_BROKERS is not set', () => {
    assert.equal(bus().backend, 'memory');
  });

  test('delivers published messages to subscribers of that topic, in order', async () => {
    const created: StoreEvent = { type: 'store.created', storeId: 's1', ownerEmail: 'owner@example.com' };
    const deleted: StoreEvent = { type: 'store.deleted', storeId: 's1' };
    const got = nextMessages('test-order', TOPICS.stores, 2);
    await emit(TOPICS.stores, created, 's1');
    await emit(TOPICS.stores, deleted, 's1');
    assert.deepEqual(await got, [created, deleted]);
  });

  test('delivers after the publisher returns, like a broker', async () => {
    let delivered = false;
    await bus().subscribe('test-async', [TOPICS.sites], async () => {
      delivered = true;
    });
    await emit(TOPICS.sites, { type: 'site.published', storeId: 's1', version: 2 }, 's1');
    assert.equal(delivered, false);
    await new Promise((r) => setImmediate(r));
    assert.equal(delivered, true);
  });

  test('a failing handler does not stop later messages', async () => {
    let calls = 0;
    const done = new Promise<void>((resolve) => {
      void bus().subscribe('test-failing', [TOPICS.orders], async () => {
        calls++;
        if (calls === 1) throw new Error('handler failed');
        resolve();
      });
    });
    const order = { type: 'order.placed', storeId: 's1', orderId: 'o', number: 'TDS-1001', total: 1, currency: 'USD' } as const;
    const quiet = console.error;
    console.error = () => undefined;
    try {
      await emit(TOPICS.orders, order, 's1');
      await emit(TOPICS.orders, { ...order, orderId: 'o2' }, 's1');
      await done;
    } finally {
      console.error = quiet;
    }
    assert.equal(calls, 2);
  });
});
