import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { createDemoStore, deleteStoreQuietly, del, eventually, expectStatus, GATEWAY_URL, get, patch, post, placeOrder } from './gateway';

interface BuilderData {
  draft: { pages: { id: string; sections: { id: string; component: string }[] }[] };
  exists: boolean;
  liveVersion: number;
  versions: { version: number }[];
}

const homeSectionIds = (data: BuilderData) => data.draft.pages.find((p) => p.id === 'home')!.sections.map((s) => s.id);

/**
 * One store through its whole life, across every service: studio creates it
 * (a Kafka job), cms seeds and publishes it, catalog sells from it, a rename
 * reaches cms through a Kafka event, and deleting it cleans up everywhere.
 */
describe('store lifecycle', () => {
  let storeId: string | undefined;
  let name = '';

  after(() => deleteStoreQuietly(storeId));

  test('studio creates the store and the worker publishes version 1', async () => {
    ({ storeId, name } = await createDemoStore('Lifecycle'));
    const store = expectStatus(await get(`/studio/stores/${storeId}`), 200, 'get store');
    assert.equal(store.name, name);
    const site = expectStatus(await get(`/cms/stores/${storeId}/site`), 200, 'live site');
    assert.equal(site.version, 1);
  });

  test('a builder edit goes to the draft, not the live site', async () => {
    const before = expectStatus(await get<BuilderData>(`/cms/stores/${storeId}/builder`), 200, 'builder');
    const [first, second] = homeSectionIds(before);
    expectStatus(await post(`/cms/stores/${storeId}/edits`, { op: 'move', page: 'home', fields: [['section', first], ['direction', 'down']] }), 200, 'move');

    const afterEdit = expectStatus(await get<BuilderData>(`/cms/stores/${storeId}/builder`), 200, 'builder');
    assert.equal(afterEdit.exists, true);
    assert.deepEqual(homeSectionIds(afterEdit).slice(0, 2), [second, first]);
    assert.equal(expectStatus(await get(`/cms/stores/${storeId}/site`), 200, 'live site').version, 1);
  });

  test('invalid edits are refused with 400', async () => {
    const reply = await post(`/cms/stores/${storeId}/edits`, { op: 'add', page: 'home', fields: [['component', 'no-such-section']] });
    assert.equal(reply.status, 400);
  });

  test('publishing makes the draft version 2, and rollback restores version 1', async () => {
    assert.deepEqual(expectStatus(await post(`/cms/stores/${storeId}/publish`), 200, 'publish'), { version: 2 });
    assert.equal(expectStatus(await get(`/cms/stores/${storeId}/site`), 200, 'live site').version, 2);
    assert.equal((await post(`/cms/stores/${storeId}/publish`)).status, 400, 'nothing left to publish');

    const restored = expectStatus(await post(`/cms/stores/${storeId}/rollback`, { version: 1 }), 200, 'rollback');
    assert.equal(expectStatus(await get(`/cms/stores/${storeId}/site`), 200, 'live site').version, restored.version);
  });

  test('a rename reaches the published site through a Kafka event', async () => {
    const newName = `${name} Renamed`;
    expectStatus(await patch(`/studio/stores/${storeId}`, { name: newName }), 200, 'rename');
    assert.equal(expectStatus(await get(`/studio/stores/${storeId}`), 200, 'get store').name, newName);
    // cms writes the header logo in capitals, cut to 24 characters.
    const logo = newName.toUpperCase().slice(0, 24);
    await eventually('the site header to show the new name', async () => {
      const site = await get<{ chrome: { header: { component: string; props: Record<string, unknown> }[] } }>(`/cms/stores/${storeId}/site`);
      return site.body.chrome.header.find((s) => s.component === 'site-header')?.props['logo'] === logo ? true : undefined;
    });
    name = newName;
  });

  test('the code export is a zip', async () => {
    const res = await fetch(`${GATEWAY_URL}/studio/stores/${storeId}/export`, {
      headers: process.env['GATEWAY_API_KEY'] ? { 'x-api-key': process.env['GATEWAY_API_KEY'] } : {},
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /zip/);
    const bytes = new Uint8Array(await res.arrayBuffer());
    assert.deepEqual([...bytes.slice(0, 2)], [0x50, 0x4b], 'zip files start with "PK"');
  });

  test('deleting the store removes it from every service', async () => {
    await placeOrder(storeId!);
    expectStatus(await del(`/studio/stores/${storeId}`), 200, 'delete');
    const deleted = storeId!;
    storeId = undefined;

    assert.equal((await get(`/studio/stores/${deleted}`)).status, 404);
    await eventually('cms and catalog to forget the store', async () => {
      const [site, adapter] = await Promise.all([get(`/cms/stores/${deleted}/site`), get(`/catalog/stores/${deleted}/adapter`)]);
      return site.status === 404 && adapter.status === 404 ? true : undefined;
    });
  });
});
