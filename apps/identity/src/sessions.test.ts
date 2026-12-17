import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { deleteSession, getSession, isSessionId, newSessionId, updateSession } from './sessions';

// Unit tests use the in-memory store; Redis is covered by the services e2e suite.
delete process.env['REDIS_URL'];

describe('session ids', () => {
  test('are 43-character base64url strings and unique', () => {
    const ids = new Set(Array.from({ length: 100 }, newSessionId));
    assert.equal(ids.size, 100);
    for (const id of ids) assert.ok(isSessionId(id), id);
  });

  test('anything else is rejected before touching the store', () => {
    for (const bad of ['', 'short', `${newSessionId()}x`, `${newSessionId().slice(0, 42)}!`, '../../etc/passwd'.padEnd(43, 'a')]) {
      assert.equal(isSessionId(bad), false, bad);
    }
  });
});

describe('sessions', () => {
  test('a new id has no session until one is written', async () => {
    assert.equal(await getSession(newSessionId()), null);
  });

  test('updateSession creates the session, then changes it in place', async () => {
    const sid = newSessionId();
    const created = await updateSession(sid, (s) => {
      s.carts['atelier-demo'] = 'cart-1';
    });
    assert.deepEqual(created.carts, { 'atelier-demo': 'cart-1' });
    assert.equal(created.user, null);

    await updateSession(sid, (s) => {
      s.carts['street-demo'] = 'cart-2';
      s.shoppers['atelier-demo'] = { email: 'shopper@example.com' };
    });
    const read = await getSession(sid);
    assert.deepEqual(read?.carts, { 'atelier-demo': 'cart-1', 'street-demo': 'cart-2' });
    assert.deepEqual(read?.shoppers, { 'atelier-demo': { email: 'shopper@example.com' } });
    assert.equal(read?.createdAt, created.createdAt);
  });

  test('sessions are separate from each other', async () => {
    const a = newSessionId();
    const b = newSessionId();
    await updateSession(a, (s) => {
      s.carts['atelier-demo'] = 'cart-a';
    });
    assert.equal(await getSession(b), null);
  });

  test('deleteSession removes it', async () => {
    const sid = newSessionId();
    await updateSession(sid, () => undefined);
    await deleteSession(sid);
    assert.equal(await getSession(sid), null);
  });
});
