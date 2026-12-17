import 'server-only';
import type { StoreLabels } from '@trika/commerce-sdk';
import type { StoreConfig } from '@trika/page-schema';
import { api, seg } from './api';

/** The store's content CMS (Kibo CMS) is read by the catalog service; these are thin calls to it. */

/** CMS wording and script hosts for a store's render context. Never fails a page: a CMS outage just means defaults. */
export async function cmsContext(store: Pick<StoreConfig, 'id'>): Promise<{ labels?: StoreLabels; cmsScriptHosts?: string[] }> {
  try {
    return await api.get(`/catalog/stores/${seg(store.id)}/content/context`);
  } catch (error) {
    console.error('CMS context failed', (error as Error).message);
    return {};
  }
}

/** What the Kibo CMS serves this store right now, for the builder's Kibo tab. */
export async function cmsStatus(storeId: string): Promise<{ ok: boolean; lines: string[] }> {
  try {
    return await api.get(`/catalog/stores/${seg(storeId)}/content/status`);
  } catch (error) {
    return { ok: false, lines: [`Could not reach the catalog service: ${(error as Error).message.slice(0, 160)}`] };
  }
}
