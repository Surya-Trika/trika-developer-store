'use server';

import { redirect } from 'next/navigation';
import { discardDraft, editDraft, publishDraft, rollback, type EditOp } from '../../../../lib/site-store';
import { renameStore } from '../../../../lib/stores';
import { requireStoreAccess } from '../../../../lib/studio-access';

/**
 * Page-builder form actions. The cms service owns the draft: each action
 * sends the form to it, then returns to the editor with a notice or error.
 * The store id comes from the form, so every action first checks that the
 * signed-in user may manage that store.
 */

const back = (storeId: string, params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  return `/studio/${storeId}/edit?${q}`;
};

/** Applies one edit to the draft, then returns to the editor (on the given tab, if any). */
async function edit(form: FormData, op: EditOp, returnPage?: string) {
  const storeId = String(form.get('storeId'));
  await requireStoreAccess(storeId);
  const pageKey = returnPage ?? String(form.get('page') ?? 'home');
  let section: string | undefined = String(form.get('section') ?? '') || undefined;
  let notice: string;
  try {
    const result = await editDraft(storeId, op, form);
    if (result.section !== undefined) section = result.section || undefined;
    notice = result.notice;
  } catch (error) {
    redirect(back(storeId, { page: pageKey, section, error: (error as Error).message.slice(0, 200) }));
  }
  redirect(back(storeId, { page: pageKey, section, notice }));
}

export async function moveSectionAction(form: FormData) {
  await edit(form, 'move');
}

export async function removeSectionAction(form: FormData) {
  await edit(form, 'remove');
}

export async function addSectionAction(form: FormData) {
  await edit(form, 'add');
}

export async function updateSectionAction(form: FormData) {
  await edit(form, 'update');
}

/** Brand & theme: renames the store (studio) when the site name changed, then updates the draft (cms). */
export async function updateThemeAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  await requireStoreAccess(storeId);
  const siteName = String(form.get('siteName') ?? '').trim();
  if (siteName.length >= 2) await renameStore(storeId, siteName);
  await edit(form, 'theme');
}

/** Adds the Kibo CMS sections (promo bar, mega menu, footer, banners, dealer page) to the draft of an existing store. */
export async function addCmsSectionsAction(form: FormData) {
  await edit(form, 'add-cms-sections', 'kibo');
}

export async function publishAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  await requireStoreAccess(storeId);
  let version: number;
  try {
    ({ version } = await publishDraft(storeId));
  } catch (error) {
    redirect(back(storeId, { error: (error as Error).message }));
  }
  redirect(back(storeId, { notice: `Published as version ${version}` }));
}

export async function discardAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  await requireStoreAccess(storeId);
  await discardDraft(storeId);
  redirect(back(storeId, { notice: 'Draft discarded' }));
}

export async function rollbackAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  await requireStoreAccess(storeId);
  const version = Number(form.get('version'));
  let published: number;
  try {
    ({ version: published } = await rollback(storeId, version));
  } catch (error) {
    redirect(back(storeId, { error: (error as Error).message }));
  }
  redirect(back(storeId, { notice: `Version ${version} restored as version ${published}` }));
}
