import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';
import { cached, kv } from './kv';

// Unit tests use the in-memory store; the Redis store is covered by the services e2e suite.
delete process.env['REDIS_URL'];

describe('kv (memory)', () => {
  afterEach(async () => {
    mock.timers.reset();
    await kv().delPrefix('');
  });

  test('uses the memory store when REDIS_URL is not set', () => {
    assert.equal(kv().backend, 'memory');
  });

  test('stores and reads JSON', async () => {
    await kv().setJson('a', { n: 1, list: ['x'] });
    assert.deepEqual(await kv().getJson('a'), { n: 1, list: ['x'] });
    assert.equal(await kv().getJson('missing'), null);
  });

  test('expires entries after their TTL, and touch extends it', async () => {
    mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    await kv().setJson('short', 1, 10);
    await kv().setJson('touched', 2, 10);

    mock.timers.tick(9_000);
    await kv().touch('touched', 10);
    mock.timers.tick(2_000);

    assert.equal(await kv().getJson('short'), null);
    assert.equal(await kv().getJson('touched'), 2);
  });

  test('delPrefix removes only keys with that prefix', async () => {
    await kv().setJson('catalog:s1:a', 1);
    await kv().setJson('catalog:s1:b', 2);
    await kv().setJson('catalog:s2:a', 3);
    await kv().delPrefix('catalog:s1:');
    assert.equal(await kv().getJson('catalog:s1:a'), null);
    assert.equal(await kv().getJson('catalog:s1:b'), null);
    assert.equal(await kv().getJson('catalog:s2:a'), 3);
  });
});

describe('cached', () => {
  test('loads once and serves the cached value after that', async () => {
    let loads = 0;
    const load = async () => ++loads;
    assert.equal(await cached('c:1', 60, load), 1);
    assert.equal(await cached('c:1', 60, load), 1);
    assert.equal(loads, 1);
  });

  test('caches falsy values too', async () => {
    let loads = 0;
    const load = async () => {
      loads++;
      return 0;
    };
    await cached('c:zero', 60, load);
    await cached('c:zero', 60, load);
    assert.equal(loads, 1);
  });

  test('does not cache a failed load', async () => {
    await assert.rejects(cached('c:fail', 60, async () => Promise.reject(new Error('down'))), /down/);
    assert.equal(await cached('c:fail', 60, async () => 'ok'), 'ok');
  });
});
