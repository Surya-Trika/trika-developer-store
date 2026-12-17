import { DataBindingSchema, ThemeSchema, type Section, type StoreConfig } from '@trika/page-schema';
import { badRequest, cmsFor, withCmsSections } from '@trika/backend-core';
import { ADDABLE, propsFromForm } from './fields';
import { getDraft, saveDraft, type SiteDraft } from './site-store';

/**
 * Page-builder edits. The builder posts its form fields as [name, value]
 * pairs; they are turned back into FormData so the field helpers read them
 * exactly as they did inside the Next.js server actions.
 */
export type EditOp = 'move' | 'remove' | 'add' | 'update' | 'theme' | 'add-cms-sections' | 'add-page' | 'remove-page';

export interface EditResult {
  /** The section to keep selected in the builder ('' clears the selection). */
  section?: string;
  notice: string;
}

/** The section list a page key points at: "header", "footer" or a page id. */
function sectionsOf(draft: SiteDraft, pageKey: string): Section[] {
  if (pageKey === 'header') return draft.chrome.header;
  if (pageKey === 'footer') return draft.chrome.footer;
  const page = draft.pages.find((p) => p.id === pageKey);
  if (!page) throw badRequest(`Page "${pageKey}" not found`);
  return page.sections;
}

function toFormData(fields: [string, string][]): FormData {
  const form = new FormData();
  for (const [k, v] of fields) form.append(k, v);
  return form;
}

/** Loads the draft, applies the change, validates and saves it. Validation errors become 400s. */
interface NavLink {
  label: string;
  href: string;
}

function syncChromeMenu(draft: SiteDraft, item: NavLink, action: 'add' | 'remove') {
  const header = draft.chrome.header.find((s) => s.component === 'site-header');
  if (header) {
    const extra = Array.isArray(header.props['extraLinks']) ? (header.props['extraLinks'] as NavLink[]) : [];
    const filtered = extra.filter((l) => l.href !== item.href);
    header.props['extraLinks'] = action === 'add' ? [...filtered, item] : filtered;
    if (action === 'remove' && Array.isArray(header.props['links'])) {
      header.props['links'] = (header.props['links'] as NavLink[]).filter((l) => l.href !== item.href);
    }
  }
  const footer = draft.chrome.footer.find((s) => s.component === 'site-footer');
  if (footer && Array.isArray(footer.props['columns'])) {
    const columns = footer.props['columns'] as { heading: string; links: NavLink[] }[];
    if (action === 'add') {
      const targetCol = columns[columns.length - 1];
      if (targetCol && !targetCol.links.some((l) => l.href === item.href)) {
        targetCol.links = [...targetCol.links, item];
      }
    } else {
      for (const col of columns) {
        col.links = col.links.filter((l) => l.href !== item.href);
      }
    }
  }
}

export async function applyEdit(store: StoreConfig, op: EditOp, pageKey: string, fields: [string, string][]): Promise<EditResult> {
  const form = toFormData(fields);
  const { draft } = await getDraft(store);
  let section: string | undefined;
  let notice = 'Saved to draft';
  let next: SiteDraft = draft;

  try {
    switch (op) {
      case 'move': {
        const list = sectionsOf(draft, pageKey);
        const i = list.findIndex((s) => s.id === form.get('section'));
        const j = i + (form.get('direction') === 'up' ? -1 : 1);
        if (i >= 0 && j >= 0 && j < list.length) [list[i], list[j]] = [list[j] as Section, list[i] as Section];
        break;
      }
      case 'remove': {
        const list = sectionsOf(draft, pageKey);
        const i = list.findIndex((s) => s.id === form.get('section'));
        if (i >= 0) list.splice(i, 1);
        section = '';
        notice = 'Section removed';
        break;
      }
      case 'add': {
        const component = String(form.get('component'));
        const preset = ADDABLE[component];
        if (!preset || (component.startsWith('cms-') && !cmsFor(store))) throw badRequest(`"${component}" cannot be added here`);
        const list = sectionsOf(draft, pageKey);
        const id = `${component}-${Math.random().toString(36).slice(2, 6)}`;
        list.push({ id, component, props: structuredClone(preset.props), data: preset.data ? structuredClone(preset.data) : undefined, slot: 'main' });
        section = id;
        notice = 'Section added';
        break;
      }
      case 'update': {
        const target = sectionsOf(draft, pageKey).find((s) => s.id === form.get('section'));
        if (!target) throw badRequest('Section not found');
        const { props, error } = propsFromForm(target.component, form);
        if (error || !props) throw badRequest(error ?? 'Invalid values');
        target.props = props;
        const source = form.get('data.source');
        if (source) {
          const binding = DataBindingSchema.safeParse({
            source,
            value: String(form.get('data.value') ?? '').trim() || undefined,
            limit: Number(form.get('data.limit')) || undefined,
          });
          if (!binding.success) throw badRequest(`Products: ${binding.error.issues[0]?.message ?? 'invalid'}`);
          target.data = binding.data;
        }
        break;
      }
      case 'theme': {
        const siteName = String(form.get('siteName') ?? '').trim();
        const theme = ThemeSchema.safeParse({
          primary: form.get('primary'),
          accent: form.get('accent'),
          background: form.get('background'),
          text: form.get('text'),
          font: form.get('font'),
          radius: Number(form.get('radius')),
        });
        if (!theme.success) throw badRequest(`Theme: ${theme.error.issues[0]?.message ?? 'invalid'}`);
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
        notice = 'Brand & theme saved to draft';
        break;
      }
      case 'add-cms-sections': {
        if (!cmsFor(store)) throw badRequest('Kibo CMS is not configured for this store');
        next = withCmsSections(draft, store);
        notice = 'Kibo CMS sections added to the draft: preview, then Publish';
        break;
      }
      case 'add-page': {
        const form = toFormData(fields);
        const title = String(form.get('title') ?? '').trim();
        const rawSlug = String(form.get('slug') ?? title)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/(^-|-$)/g, '')
          .slice(0, 40);
        if (!title || !rawSlug) throw badRequest('Page title is required');
        const path = `/${rawSlug}`;
        if (next.pages.some((p) => p.path === path || p.id === rawSlug)) {
          throw badRequest(`A page at "${path}" already exists`);
        }
        const parsedSections = JSON.parse(String(form.get('sectionsJson') ?? '[]')) as Section[];
        const baseId = `ai-${rawSlug}`;
        const pageSections = parsedSections.map((s, idx) => ({
          ...s,
          id: s.id || `${baseId}-${idx + 1}`,
          slot: s.slot || 'main',
        }));
        next.pages = [
          ...next.pages,
          { id: rawSlug, type: 'content', title, path, layout: 'full-width', sections: pageSections },
        ];
        syncChromeMenu(next, { label: title, href: path }, 'add');
        section = rawSlug;
        notice = `Created "${title}" (${path})`;
        break;
      }
      case 'remove-page': {
        const pageId = String(toFormData(fields).get('page') ?? '');
        const target = next.pages.find((p) => p.id === pageId);
        if (!target) throw badRequest(`Page "${pageId}" not found`);
        if (target.type !== 'content') throw badRequest('Core storefront pages cannot be deleted');
        next.pages = next.pages.filter((p) => p.id !== pageId);
        if (target.path) syncChromeMenu(next, { label: target.title, href: target.path }, 'remove');
        notice = `Deleted "${target.title}"`;
        break;
      }
    }
    await saveDraft(next);
  } catch (error) {
    // saveDraft throws plain errors for sections that fail the component registry.
    if (error instanceof Error && error.name !== 'HttpError') throw badRequest(error.message.slice(0, 300));
    throw error;
  }
  return { section, notice };
}
