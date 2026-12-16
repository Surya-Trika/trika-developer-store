import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { componentRegistry } from '@trika/components';
import type { Section, SiteVersion } from '@trika/page-schema';
import { ADDABLE, fieldLabel, fieldsFor } from '../../../../lib/builder/fields';
import { getDraft, getPublishedSite, listVersionInfo } from '../../../../lib/site-store';
import { adapterFor, getStore } from '../../../../lib/stores';
import { BackButton } from '../../back-button';
import {
  addSectionAction,
  discardAction,
  moveSectionAction,
  publishAction,
  removeSectionAction,
  rollbackAction,
  updateSectionAction,
  updateThemeAction,
} from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Page builder | Studio' };

interface Props {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ page?: string; section?: string; notice?: string; error?: string }>;
}

const label = fieldLabel;

/** A URL in the store that shows the given page, used for the draft preview. */
async function previewPath(storeId: string, page: SiteVersion['pages'][number] | undefined): Promise<string> {
  const store = await getStore(storeId);
  if (!store || !page) return '/';
  try {
    const adapter = await adapterFor(store);
    if (page.type === 'plp') return `/c/${(await adapter.listCategories())[0]?.slug ?? ''}`;
    if (page.type === 'pdp') return `/p/${(await adapter.listProducts({ pageSize: 1 })).items[0]?.slug ?? ''}`;
  } catch {
    return '/';
  }
  if (page.type === 'cart') return '/cart';
  if (page.type === 'search') return '/search?q=a';
  if (page.type === 'content') return page.path ?? '/';
  return '/';
}

export default async function BuilderPage({ params, searchParams }: Props) {
  const { storeId } = await params;
  const q = await searchParams;
  const store = await getStore(storeId);
  if (!store) notFound();

  const [{ draft, exists }, live, versions] = await Promise.all([getDraft(store), getPublishedSite(store), listVersionInfo(storeId)]);
  const pageKey = q.page ?? 'home';
  const page = draft.pages.find((p) => p.id === pageKey);
  const sections: Section[] = pageKey === 'header' ? draft.chrome.header : pageKey === 'footer' ? draft.chrome.footer : page?.sections ?? [];
  const selected = sections.find((s) => s.id === q.section);
  const hidden = (extra: Record<string, string> = {}) => (
    <>
      <input type="hidden" name="storeId" value={storeId} />
      <input type="hidden" name="page" value={pageKey} />
      {Object.entries(extra).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
    </>
  );
  const sep = (path: string) => (path.includes('?') ? '&' : '?');
  const path = pageKey === 'header' || pageKey === 'footer' || pageKey === 'theme' ? '/' : await previewPath(storeId, page);
  const previewUrl = `${path}${sep(path)}store=${storeId}&preview=draft`;
  const editUrl = (params: Record<string, string>) => `/studio/${storeId}/edit?${new URLSearchParams(params)}`;

  return (
    <div className="st st-builder">
      <header className="st-top">
        <BackButton href="/studio/stores" />
        <Link className="st-logo" href="/studio">Trika Developer Store</Link>
        <span className="st-top__tag">Page builder</span>
        <strong className="st-builder__store">{store.name}</strong>
        <span className={`st-status ${exists ? 'is-draft' : ''}`}>
          {exists ? `Unpublished changes (based on v${draft.basedOn})` : `Live: version ${live.version}`}
        </span>
        <div className="st-builder__top-actions">
          <a className="st-secondary" href={`/api/stores/${store.id}/download`} download>Download code</a>
          <a className="st-secondary" href={previewUrl} target="_blank" rel="noreferrer">Preview</a>
          {exists && (
            <form action={discardAction}>{hidden()}<button className="st-secondary" type="submit">Discard</button></form>
          )}
          <form action={publishAction}>{hidden()}<button className="st-submit" type="submit" disabled={!exists}>Publish</button></form>
        </div>
      </header>

      {q.error && <p className="st-error st-builder__msg" role="alert">{q.error}</p>}
      {q.notice && <p className="st-notice st-builder__msg">{q.notice}</p>}

      <div className="st-builder__grid">
        <nav className="st-builder__nav">
          <h3>Pages</h3>
          {draft.pages.map((p) => (
            <Link key={p.id} href={editUrl({ page: p.id })} className={pageKey === p.id ? 'is-active' : ''}>
              {p.title} <small>{p.path ?? p.type}</small>
            </Link>
          ))}
          <h3>Site</h3>
          <Link href={editUrl({ page: 'header' })} className={pageKey === 'header' ? 'is-active' : ''}>Header</Link>
          <Link href={editUrl({ page: 'footer' })} className={pageKey === 'footer' ? 'is-active' : ''}>Footer</Link>
          <Link href={editUrl({ page: 'theme' })} className={pageKey === 'theme' ? 'is-active' : ''}>Brand, colours &amp; font</Link>
          <h3>Versions</h3>
          <ul className="st-versions">
            {versions.map((v) => (
              <li key={v.version}>
                <span>v{v.version} · {new Date(v.publishedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                {v.version === live.version ? (
                  <small>live</small>
                ) : (
                  <form action={rollbackAction}>{hidden({ version: String(v.version) })}<button type="submit">Restore</button></form>
                )}
              </li>
            ))}
          </ul>
        </nav>

        <section className="st-builder__main">
          {pageKey === 'theme' ? (() => {
            const headerSection = draft.chrome.header.find((s) => s.component === 'site-header');
            const currentLogo = typeof headerSection?.props['logo'] === 'string' ? headerSection.props['logo'] : store.name;
            const currentLogoUrl = typeof headerSection?.props['logoUrl'] === 'string' ? headerSection.props['logoUrl'] : '';
            return (
              <form action={updateThemeAction} className="st-panel">
                {hidden()}
                <h2>Brand, colours &amp; font</h2>
                <label className="st-field">
                  Site name
                  <input name="siteName" type="text" required minLength={2} maxLength={40} defaultValue={store.name} />
                </label>
                <div className="st-theme-grid">
                  <label className="st-field">
                    Logo wordmark
                    <input name="logo" type="text" maxLength={24} defaultValue={currentLogo} />
                  </label>
                  <label className="st-field">
                    Logo image URL
                    <input name="logoUrl" type="text" defaultValue={currentLogoUrl} placeholder="https://... (optional)" />
                  </label>
                </div>
                <div className="st-theme-grid">
                  {(['primary', 'accent', 'background', 'text'] as const).map((k) => (
                    <label key={k} className="st-field">{label(k)}<input type="color" name={k} defaultValue={draft.theme[k]} /></label>
                  ))}
                  <label className="st-field">
                    Font
                    <select name="font" defaultValue={draft.theme.font}>
                      <option value="sans">Sans serif</option>
                      <option value="serif">Serif</option>
                    </select>
                  </label>
                  <label className="st-field">Corner radius (px)<input type="number" name="radius" min={0} max={24} defaultValue={draft.theme.radius} /></label>
                </div>
                <button className="st-submit" type="submit">Save to draft</button>
              </form>
            );
          })() : (
            <>
              <div className="st-panel">
                <h2>{pageKey === 'header' ? 'Header' : pageKey === 'footer' ? 'Footer' : page?.title} sections</h2>
                {page && <p className="st-muted">Layout: {page.layout}</p>}
                <ol className="st-sections">
                  {sections.map((s, i) => (
                    <li key={s.id} className={s.id === q.section ? 'is-active' : ''}>
                      <Link href={editUrl({ page: pageKey, section: s.id })} className="st-sections__name">
                        <strong>{componentRegistry[s.component]?.label ?? s.component}</strong>
                        <small>{String(s.props['heading'] ?? s.props['text'] ?? s.props['logo'] ?? s.id).slice(0, 60)}</small>
                      </Link>
                      <div className="st-sections__tools">
                        <form action={moveSectionAction}>{hidden({ section: s.id, direction: 'up' })}<button type="submit" disabled={i === 0} aria-label="Move up">↑</button></form>
                        <form action={moveSectionAction}>{hidden({ section: s.id, direction: 'down' })}<button type="submit" disabled={i === sections.length - 1} aria-label="Move down">↓</button></form>
                        <form action={removeSectionAction}>{hidden({ section: s.id })}<button type="submit" aria-label="Remove">✕</button></form>
                      </div>
                    </li>
                  ))}
                </ol>
                <form action={addSectionAction} className="st-add">
                  {hidden()}
                  <select name="component" aria-label="Section to add">
                    {Object.keys(ADDABLE).map((c) => <option key={c} value={c}>{componentRegistry[c]?.label ?? c}</option>)}
                  </select>
                  <button className="st-secondary" type="submit">Add section</button>
                </form>
              </div>

              {selected && (
                <form action={updateSectionAction} className="st-panel">
                  {hidden({ section: selected.id })}
                  <h2>{componentRegistry[selected.component]?.label}</h2>
                  <p className="st-muted">{componentRegistry[selected.component]?.description}</p>
                  {fieldsFor(selected.component).map((f) => {
                    const value = selected.props[f.key];
                    if (f.kind === 'boolean') {
                      return <label key={f.key} className="st-check"><input type="checkbox" name={`prop.${f.key}`} defaultChecked={value !== false} />{label(f.key)}</label>;
                    }
                    if (f.kind === 'enum') {
                      return (
                        <label key={f.key} className="st-field">{label(f.key)}
                          <select name={`prop.${f.key}`} defaultValue={String(value ?? f.options[0])}>
                            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </label>
                      );
                    }
                    if (f.kind === 'json') {
                      return (
                        <label key={f.key} className="st-field"><span>{label(f.key)} <small>(JSON)</small></span>
                          <textarea name={`prop.${f.key}`} rows={6} defaultValue={value === undefined ? '' : JSON.stringify(value, null, 2)} className="st-code" />
                        </label>
                      );
                    }
                    if (f.kind === 'number') {
                      return <label key={f.key} className="st-field">{label(f.key)}<input type="number" name={`prop.${f.key}`} defaultValue={value === undefined ? '' : String(value)} /></label>;
                    }
                    return (
                      <label key={f.key} className="st-field"><span>{label(f.key)}{f.optional && <small> (optional)</small>}</span>
                        {f.long
                          ? <textarea name={`prop.${f.key}`} rows={3} defaultValue={String(value ?? '')} />
                          : <input name={`prop.${f.key}`} defaultValue={String(value ?? '')} />}
                      </label>
                    );
                  })}
                  {selected.data && ['collection', 'category', 'search'].includes(selected.data.source) && (
                    <fieldset className="st-binding">
                      <legend>Products shown</legend>
                      <label className="st-field">Source
                        <select name="data.source" defaultValue={selected.data.source}>
                          <option value="collection">Collection</option>
                          <option value="category">Category</option>
                          <option value="search">Search term</option>
                        </select>
                      </label>
                      <label className="st-field">Collection, category slug or search term
                        <input name="data.value" defaultValue={'value' in selected.data ? selected.data.value : ''} />
                      </label>
                      <label className="st-field">How many
                        <input type="number" name="data.limit" min={1} max={48} defaultValue={'limit' in selected.data ? selected.data.limit : 8} />
                      </label>
                    </fieldset>
                  )}
                  <button className="st-submit" type="submit">Save to draft</button>
                </form>
              )}
            </>
          )}
        </section>

        <section className="st-builder__preview">
          <div className="st-builder__preview-bar">
            <span>Draft preview</span>
            <a href={previewUrl} target="_blank" rel="noreferrer">Open in new tab</a>
          </div>
          <iframe key={previewUrl + (q.notice ?? '')} src={`${previewUrl}&embed=1`} title="Draft preview" />
        </section>
      </div>
    </div>
  );
}
