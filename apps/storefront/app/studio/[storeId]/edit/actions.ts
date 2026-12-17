'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LEGACY_SHOPPER_COOKIE } from '../../../../lib/auth';
import { signOutShopper } from '../../../../lib/shopper-auth';
import { discardDraft, editDraft, publishDraft, rollback, type EditOp } from '../../../../lib/site-store';
import { getStore, renameStore, updateStorePackages } from '../../../../lib/stores';
import { requireStoreAccess } from '../../../../lib/studio-access';
import { generatePageProposal, generateSectionProposal, type AiSectionProposal } from './ai-section';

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

export interface AiChatMessage {
  role: 'user' | 'assistant';
  text: string;
  proposal?: AiSectionProposal;
}

export interface AiChatState {
  messages: AiChatMessage[];
  error: string | null;
}

export async function generateAiSectionAction(prev: AiChatState, form: FormData): Promise<AiChatState> {
  const storeId = String(form.get('storeId') ?? '');
  const pageKey = String(form.get('page') ?? 'home');
  const prompt = String(form.get('prompt') ?? '').trim();
  if (!prompt) return { ...prev, error: 'Describe the section you want to create.' };
  await requireStoreAccess(storeId);
  const store = await getStore(storeId);
  const proposal = await generateSectionProposal(prompt, store?.name ?? 'Storefront', pageKey);
  return {
    error: null,
    messages: [
      ...prev.messages,
      { role: 'user', text: prompt },
      { role: 'assistant', text: proposal.summary, proposal },
    ],
  };
}

export async function addAiSectionAction(form: FormData) {
  const storeId = String(form.get('storeId') ?? '');
  const pageKey = String(form.get('page') ?? 'home');
  const component = String(form.get('component') ?? '');
  const propsRaw = String(form.get('propsJson') ?? '{}');
  await requireStoreAccess(storeId);

  let sectionId: string | undefined;
  try {
    const addForm = new FormData();
    addForm.set('storeId', storeId);
    addForm.set('page', pageKey);
    addForm.set('component', component);
    const added = await editDraft(storeId, 'add', addForm);
    sectionId = added.section;

    if (sectionId) {
      const parsed = JSON.parse(propsRaw) as Record<string, unknown>;
      const updateForm = new FormData();
      updateForm.set('storeId', storeId);
      updateForm.set('page', pageKey);
      updateForm.set('section', sectionId);
      for (const [k, v] of Object.entries(parsed)) {
        if (v === undefined || v === null) continue;
        if (typeof v === 'boolean') {
          if (v) updateForm.set(`prop.${k}`, 'on');
        } else if (typeof v === 'object') {
          updateForm.set(`prop.${k}`, JSON.stringify(v));
        } else {
          updateForm.set(`prop.${k}`, String(v));
        }
      }
      await editDraft(storeId, 'update', updateForm);
    }
  } catch (error) {
    redirect(back(storeId, { page: pageKey, error: (error as Error).message.slice(0, 200) }));
  }
  redirect(back(storeId, { page: pageKey, section: sectionId, notice: `Added AI ${component} section` }));
}

export async function updateIntegrationsAction(form: FormData) {
  const storeId = String(form.get('storeId') ?? '');
  await requireStoreAccess(storeId);
  const packages = form.getAll('packages').filter((v): v is string => typeof v === 'string' && v.length > 0);
  try {
    const store = await getStore(storeId);
    await updateStorePackages(storeId, packages);
    if (store) await signOutShopper(store).catch(() => undefined);
    (await cookies()).delete(LEGACY_SHOPPER_COOKIE);
    revalidatePath('/', 'layout');
  } catch (error) {
    redirect(back(storeId, { page: 'integrations', error: (error as Error).message.slice(0, 200) }));
  }
  redirect(back(storeId, { page: 'integrations', notice: 'Integrations & packages saved (shopper signed out)', t: String(Date.now()) }));
}

export async function createAiPageAction(form: FormData) {
  const storeId = String(form.get('storeId') ?? '');
  const prompt = String(form.get('prompt') ?? '').trim();
  await requireStoreAccess(storeId);
  if (!prompt) {
    redirect(back(storeId, { page: 'new-page', error: 'Describe the page you want to create.' }));
  }
  const store = await getStore(storeId);
  const proposal = await generatePageProposal(prompt, store?.name ?? 'Storefront');
  const addForm = new FormData();
  addForm.set('storeId', storeId);
  addForm.set('page', proposal.slug);
  addForm.set('title', proposal.title);
  addForm.set('slug', proposal.slug);
  addForm.set('sectionsJson', JSON.stringify(proposal.sections));
  let createdId = proposal.slug;
  let notice = `Created "${proposal.title}"`;
  try {
    const res = await editDraft(storeId, 'add-page', addForm);
    if (res.section) createdId = res.section;
    notice = res.notice;
  } catch (error) {
    redirect(back(storeId, { page: 'new-page', error: (error as Error).message.slice(0, 200) }));
  }
  redirect(back(storeId, { page: createdId, notice }));
}

export async function removePageAction(form: FormData) {
  const storeId = String(form.get('storeId') ?? '');
  const pageKey = String(form.get('page') ?? '');
  await requireStoreAccess(storeId);
  let notice = 'Page deleted';
  try {
    const res = await editDraft(storeId, 'remove-page', form);
    notice = res.notice;
  } catch (error) {
    redirect(back(storeId, { page: pageKey, error: (error as Error).message.slice(0, 200) }));
  }
  redirect(back(storeId, { page: 'home', notice }));
}
