import 'server-only';
import type { SiteVersion, StoreConfig } from '@trika/page-schema';
import { api, seg } from './api';

/** Sites (published versions and the draft) live in the cms service; these are thin calls to it. */

export type SiteDraft = Omit<SiteVersion, 'version' | 'publishedAt'> & { basedOn: number; updatedAt: string };

export interface VersionInfo {
  version: number;
  publishedAt: string;
}

export interface BuilderData {
  draft: SiteDraft;
  exists: boolean;
  liveVersion: number;
  versions: VersionInfo[];
}

/** The site to render: the draft when previewing (falls back to live), otherwise the live version. */
export async function getSiteForRequest(store: Pick<StoreConfig, 'id'>, preview: boolean): Promise<SiteVersion> {
  return api.get<SiteVersion>(`/cms/stores/${seg(store.id)}/site${preview ? '?preview=1' : ''}`);
}

/** The draft, the live version number and the version history, for the page builder. */
export async function getBuilderData(storeId: string): Promise<BuilderData> {
  return api.get<BuilderData>(`/cms/stores/${seg(storeId)}/builder`);
}

export type EditOp = 'move' | 'remove' | 'add' | 'update' | 'theme' | 'add-cms-sections' | 'add-page' | 'remove-page';

/**
 * Sends one page-builder form to the cms service. The form's fields go as
 * [name, value] pairs; cms validates and saves the draft.
 */
export async function editDraft(storeId: string, op: EditOp, form: FormData): Promise<{ section?: string; notice: string }> {
  const fields = [...form.entries()].filter((e): e is [string, string] => typeof e[1] === 'string');
  return api.post(`/cms/stores/${seg(storeId)}/edits`, { op, page: String(form.get('page') ?? 'home'), fields });
}

export async function publishDraft(storeId: string): Promise<{ version: number }> {
  return api.post(`/cms/stores/${seg(storeId)}/publish`);
}

export async function discardDraft(storeId: string): Promise<void> {
  await api.delete(`/cms/stores/${seg(storeId)}/draft`);
}

/** Restores an earlier version by publishing it again as the newest version. */
export async function rollback(storeId: string, version: number): Promise<{ version: number }> {
  return api.post(`/cms/stores/${seg(storeId)}/rollback`, { version });
}
