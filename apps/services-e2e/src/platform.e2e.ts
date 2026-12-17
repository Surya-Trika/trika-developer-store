import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { del, expectStatus, GATEWAY_URL, get, post, put } from './gateway';

describe('gateway', () => {
  test('every service is up', async () => {
    const body = expectStatus(await get<{ ok: boolean; services: Record<string, string> }>('/health/services'), 200, 'health');
    assert.deepEqual(body.services, { identity: 'up', catalog: 'up', cms: 'up', studio: 'up' });
  });

  test('internal routes are not reachable from outside', async () => {
    const reply = await get('/studio/internal/stores/atelier-demo/adapter-settings');
    assert.equal(reply.status, 404);
  });

  test('unknown services are 404', async () => {
    assert.equal((await get('/nope/anything')).status, 404);
  });

  test('calls without the API key are refused when one is set', { skip: !process.env['GATEWAY_API_KEY'] && 'GATEWAY_API_KEY is not set' }, async () => {
    const res = await fetch(`${GATEWAY_URL}/studio/stores`);
    assert.equal(res.status, 401);
    const wrong = await fetch(`${GATEWAY_URL}/studio/stores`, { headers: { 'x-api-key': 'wrong-key' } });
    assert.equal(wrong.status, 401);
  });
});

describe('identity: sessions', () => {
  test('a session carries carts and shoppers per store until it is deleted', async () => {
    const { sid } = expectStatus(await post<{ sid: string }>('/identity/sessions'), 200, 'create session');
    assert.match(sid, /^[A-Za-z0-9_-]{43}$/);

    expectStatus(await put(`/identity/sessions/${sid}/carts/atelier-demo`, { cartId: 'cart-1' }), 200, 'set cart');
    expectStatus(await put(`/identity/sessions/${sid}/shoppers/atelier-demo`, { shopper: { email: 'shopper@example.com' } }), 200, 'set shopper');

    const { session } = expectStatus(await get(`/identity/sessions/${sid}`), 200, 'read session');
    assert.deepEqual(session.carts, { 'atelier-demo': 'cart-1' });
    assert.deepEqual(session.shoppers, { 'atelier-demo': { email: 'shopper@example.com' } });

    expectStatus(await del(`/identity/sessions/${sid}/carts/atelier-demo`), 200, 'clear cart');
    assert.deepEqual((await get(`/identity/sessions/${sid}`)).body.session.carts, {});

    expectStatus(await del(`/identity/sessions/${sid}`), 200, 'delete session');
    assert.equal((await get(`/identity/sessions/${sid}`)).body.session, null);
  });

  test('malformed session ids are rejected', async () => {
    assert.equal((await get('/identity/sessions/not-a-session-id')).status, 400);
  });
});

describe('studio: built-in stores', () => {
  test('lists the demo stores and resolves one', async () => {
    const stores = expectStatus(await get<{ id: string }[]>('/studio/stores'), 200, 'list stores');
    const ids = stores.map((s) => s.id);
    for (const id of ['atelier-demo', 'street-demo']) assert.ok(ids.includes(id), `${id} in ${ids.join(', ')}`);
    expectStatus(await get('/studio/stores/atelier-demo'), 200, 'get store');
  });

  test('unknown stores are 404', async () => {
    assert.equal((await get('/studio/stores/no-such-store')).status, 404);
  });
});
