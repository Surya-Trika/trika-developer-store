'use server';

import { redirect } from 'next/navigation';
import { DataBindingSchema, ThemeSchema, type Section } from '@trika/page-schema';
import { ADDABLE, propsFromForm } from '../../../../lib/builder/fields';
import { discardDraft, getDraft, publishDraft, rollback, saveDraft, type SiteDraft } from '../../../../lib/site-store';
import { getStore, renameStore } from '../../../../lib/stores';

/** The section list a page key points at: "header", "footer" or a page id. */
function sectionsOf(draft: SiteDraft, pageKey: string): Section[] {
  if (pageKey === 'header') return draft.chrome.header;
  if (pageKey === 'footer') return draft.chrome.footer;
  const page = draft.pages.find((p) => p.id === pageKey);
  if (!page) throw new Error(`Page "${pageKey}" not found`);
  return page.sections;
}

const back = (storeId: string, params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])));
  return `/studio/${storeId}/edit?${q}`;
};

/** Loads the draft, applies a change, validates and saves it, then returns to the editor. */
async function edit(form: FormData, change: (draft: SiteDraft, pageKey: string) => string | void, notice = 'Saved to draft') {
  const storeId = String(form.get('storeId'));
  const pageKey = String(form.get('page') ?? 'home');
  const store = await getStore(storeId);
  if (!store) redirect('/studio');
  const { draft } = await getDraft(store);
  let section: string | undefined = String(form.get('section') ?? '') || undefined;
  try {
    const result = change(draft, pageKey);
    if (typeof result === 'string') section = result;
    await saveDraft(draft);
  } catch (error) {
    redirect(back(storeId, { page: pageKey, section, error: (error as Error).message.slice(0, 200) }));
  }
  redirect(back(storeId, { page: pageKey, section, notice }));
}

export async function moveSectionAction(form: FormData) {
  await edit(form, (draft, pageKey) => {
    const list = sectionsOf(draft, pageKey);
    const i = list.findIndex((s) => s.id === form.get('section'));
    const j = i + (form.get('direction') === 'up' ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j] as Section, list[i] as Section];
  });
}

export async function removeSectionAction(form: FormData) {
  await edit(form, (draft, pageKey) => {
    const list = sectionsOf(draft, pageKey);
    const i = list.findIndex((s) => s.id === form.get('section'));
    if (i >= 0) list.splice(i, 1);
    return '';
  }, 'Section removed');
}

export async function addSectionAction(form: FormData) {
  await edit(form, (draft, pageKey) => {
    const component = String(form.get('component'));
    const preset = ADDABLE[component];
    if (!preset) throw new Error(`"${component}" cannot be added here`);
    const list = sectionsOf(draft, pageKey);
    const id = `${component}-${Math.random().toString(36).slice(2, 6)}`;
    list.push({ id, component, props: structuredClone(preset.props), data: preset.data ? structuredClone(preset.data) : undefined, slot: 'main' });
    return id;
  }, 'Section added');
}

export async function updateSectionAction(form: FormData) {
  await edit(form, (draft, pageKey) => {
    const section = sectionsOf(draft, pageKey).find((s) => s.id === form.get('section'));
    if (!section) throw new Error('Section not found');
    const { props, error } = propsFromForm(section.component, form);
    if (error || !props) throw new Error(error ?? 'Invalid values');
    section.props = props;

    const source = form.get('data.source');
    if (source) {
      const binding = DataBindingSchema.safeParse({
        source,
        value: String(form.get('data.value') ?? '').trim() || undefined,
        limit: Number(form.get('data.limit')) || undefined,
      });
      if (!binding.success) throw new Error(`Products: ${binding.error.issues[0]?.message ?? 'invalid'}`);
      section.data = binding.data;
    }
  });
}

export async function updateThemeAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  const siteName = String(form.get('siteName') ?? '').trim();
  if (siteName.length >= 2) {
    await renameStore(storeId, siteName);
  }
  await edit(form, (draft) => {
    const theme = ThemeSchema.safeParse({
      primary: form.get('primary'),
      accent: form.get('accent'),
      background: form.get('background'),
      text: form.get('text'),
      font: form.get('font'),
      radius: Number(form.get('radius')),
    });
    if (!theme.success) throw new Error(`Theme: ${theme.error.issues[0]?.message ?? 'invalid'}`);
    draft.theme = theme.data;

    const logo = String(form.get('logo') ?? '').trim();
    const logoUrl = String(form.get('logoUrl') ?? '').trim();
    const header = draft.chrome.header.find((s) => s.component === 'site-header');
    if (header) {
      if (logo || siteName) header.props['logo'] = (logo || siteName).toUpperCase().slice(0, 24);
      if (logoUrl) header.props['logoUrl'] = logoUrl;
      else delete header.props['logoUrl'];
    }
    const footer = draft.chrome.footer.find((s) => s.component === 'site-footer');
    if (footer && siteName && typeof footer.props['note'] === 'string' && footer.props['note'].startsWith('©')) {
      footer.props['note'] = `© ${siteName}`;
    }
  }, 'Brand & theme saved to draft');
}

export async function publishAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  const store = await getStore(storeId);
  if (!store) redirect('/studio');
  let version: number;
  try {
    version = (await publishDraft(store)).version;
  } catch (error) {
    redirect(back(storeId, { error: (error as Error).message }));
  }
  redirect(back(storeId, { notice: `Published as version ${version}` }));
}

export async function discardAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  await discardDraft(storeId);
  redirect(back(storeId, { notice: 'Draft discarded' }));
}

export async function rollbackAction(form: FormData) {
  const storeId = String(form.get('storeId'));
  const version = Number(form.get('version'));
  let published: number;
  try {
    await discardDraft(storeId);
    published = (await rollback(storeId, version)).version;
  } catch (error) {
    redirect(back(storeId, { error: (error as Error).message }));
  }
  redirect(back(storeId, { notice: `Version ${version} restored as version ${published}` }));
}
