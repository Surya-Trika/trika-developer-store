import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { componentRegistry } from '@trika/components';
import type { Section, SiteVersion } from '@trika/page-schema';
import { ADDABLE, fieldLabel, fieldsFor } from '../../../../lib/builder/fields';
import { getBuilderData } from '../../../../lib/site-store';
import { adapterFor, getStore, setupOptions, storeAccount } from '../../../../lib/stores';
import { requireStoreAccess } from '../../../../lib/studio-access';
import { BackButton } from '../../back-button';
import { VtexLoginBox } from '../../vtex-login-box';
import { connectStoreAction, resetPlatformAccountAction } from '../actions';
import { KiboAccountPanel } from './kibo-account-panel';
import {
  addSectionAction,
  discardAction,
  moveSectionAction,
  publishAction,
  removePageAction,
  removeSectionAction,
  rollbackAction,
  updateSectionAction,
  updateThemeAction,
} from './actions';
import { ArchitectureDiagram } from './architecture-diagram';
import { AiPageForm } from './ai-page-form';
import { AiSectionBot } from './ai-section-bot';
import { ImageField } from './image-field';
import { IntegrationsPanel } from './integrations-panel';
import { PreviewFrame } from './preview-frame';
import { PreviewSync, ScrollIntoView } from './preview-sync';
import { ThemePatternEditor } from './theme-pattern-editor';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Page builder | Studio' };

interface Props {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ page?: string; section?: string; notice?: string; error?: string; previewPath?: string; sync?: string; t?: string }>;
}

const label = fieldLabel;

/** A URL in the store that shows the given page, used for the draft preview. */
async function previewPath(storeId: string, page: SiteVersion['pages'][number] | undefined): Promise<string> {
  if (!page) return '/';
  const store = { id: storeId };
  try {
    const adapter = await adapterFor(store);
    if (page.type === 'plp') {
      const slug = (await adapter.listCategories())[0]?.slug;
      return slug ? `/c/${slug}` : '/c';
    }
    if (page.type === 'pdp') {
      const slug = (await adapter.listProducts({ pageSize: 1 })).items[0]?.slug;
      return slug ? `/p/${slug}` : '/';
    }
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
  await requireStoreAccess(storeId);
  const q = await searchParams;
  const store = await getStore(storeId);
  if (!store) notFound();

  const [{ draft, exists, liveVersion, versions }, hasCms] = await Promise.all([
    getBuilderData(storeId),
    adapterFor(store).then((a) => a.hasCms, () => false),
  ]);
  const live = { version: liveVersion };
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
  const safePreviewPath = q.previewPath && q.previewPath.startsWith('/') && !q.previewPath.startsWith('//') ? q.previewPath : undefined;
  const path =
    safePreviewPath ??
    (pageKey === 'header' || pageKey === 'footer' || pageKey === 'theme' || pageKey === 'vtex' || pageKey === 'kibo' || pageKey === 'architecture'
      ? '/'
      : await previewPath(storeId, page));
  const previewUrl = `${path}${sep(path)}store=${storeId}&preview=draft`;
  const editUrl = (params: Record<string, string>) => `/studio/${storeId}/edit?${new URLSearchParams(params)}`;

  return (
    <div className="st st-builder">
      <PreviewSync
        storeId={storeId}
        currentPageKey={pageKey}
        pages={draft.pages.map((p) => ({ id: p.id, type: p.type, path: p.path, sectionIds: p.sections.map((s) => s.id) }))}
        headerSectionIds={draft.chrome.header.map((s) => s.id)}
        footerSectionIds={draft.chrome.footer.map((s) => s.id)}
      />
      <header className="st-top">
        <BackButton href="/studio/stores" />
        <Link className="st-logo" href="/studio">NexGen</Link>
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
          <Link href={editUrl({ page: 'new-page' })} className={`st-nav-ai ${pageKey === 'new-page' ? 'is-active' : ''}`}>
            + New AI page <small>AI</small>
          </Link>
          <h3>Site</h3>
          <Link href={editUrl({ page: 'header' })} className={pageKey === 'header' ? 'is-active' : ''}>Header</Link>
          <Link href={editUrl({ page: 'footer' })} className={pageKey === 'footer' ? 'is-active' : ''}>Footer</Link>
          <Link href={editUrl({ page: 'theme' })} className={pageKey === 'theme' ? 'is-active' : ''}>Brand, colours &amp; font</Link>
          <Link href={editUrl({ page: 'architecture' })} className={pageKey === 'architecture' ? 'is-active' : ''}>Architecture diagram</Link>
          <h3>Account</h3>
          <Link href={editUrl({ page: 'vtex' })} className={pageKey === 'vtex' ? 'is-active' : ''}>
            VTEX account <small>{store.stack.adapter === 'vtex' ? 'connected' : store.stack.adapter}</small>
          </Link>
          {store.stack.adapter === 'kibo' && (
            <Link href={editUrl({ page: 'kibo' })} className={pageKey === 'kibo' ? 'is-active' : ''}>Kibo account</Link>
          )}
          <h3>Integrations</h3>
          <Link href={editUrl({ page: 'integrations' })} className={pageKey === 'integrations' ? 'is-active' : ''}>
            Packages &amp; login <small>{(store.stack.packages ?? []).length} active</small>
          </Link>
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

        {pageKey === 'architecture' ? (
          <ArchitectureDiagram
            storeId={store.id}
            storeName={store.name}
            adapter={store.stack.adapter}
            templateId={store.templateId}
            liveVersion={live.version}
            pageCount={draft.pages.length}
            packages={store.stack.packages ?? []}
          />
        ) : (
          <>
            <section className="st-builder__main">
          {pageKey === 'vtex' ? await (async () => {
            const account = await storeAccount(storeId);
            const secrets = account.values;
            const DEFAULT_VTEX_ACCOUNT = account.defaultVtexAccount;
            const envAccount = account.env.VTEX_ACCOUNT ?? undefined;
            const activeAccount = secrets['VTEX_ACCOUNT'] || envAccount || DEFAULT_VTEX_ACCOUNT;
            const sourceLabel =
              store.stack.adapter !== 'vtex'
                ? `Currently ${store.stack.adapter} (save to switch to VTEX)`
                : secrets['VTEX_ACCOUNT']
                  ? 'Custom store account'
                  : envAccount
                    ? 'Server environment'
                    : 'Built-in default';
            return (
              <div className="st-panel">
                <div className="st-pattern-head">
                  <h2>VTEX account management</h2>
                  <span className="st-status">{sourceLabel}: {activeAccount}</span>
                </div>
                <p className="st-muted">
                  Connect your own VTEX account or leave Account name blank to use the built-in <code>{DEFAULT_VTEX_ACCOUNT}</code> demo catalog.
                </p>
                <form action={connectStoreAction} className="st-pattern-editor">
                  <input type="hidden" name="storeId" value={storeId} />
                  <input type="hidden" name="adapterId" value="vtex" />
                  <input type="hidden" name="returnTo" value={`/studio/${storeId}/edit?page=vtex`} />
                  <label className="st-field">
                    Account name
                    <input
                      name="cred.VTEX_ACCOUNT"
                      type="text"
                      defaultValue={secrets['VTEX_ACCOUNT'] ?? ''}
                      placeholder={`e.g. mystore (defaults to ${DEFAULT_VTEX_ACCOUNT})`}
                    />
                  </label>
                  <VtexLoginBox defaultAccount={DEFAULT_VTEX_ACCOUNT} hasExistingToken={Boolean(secrets['VTEX_AUTH_COOKIE'])} />
                  <div className="st-inline">
                    <button className="st-submit" type="submit">Test &amp; connect VTEX</button>
                  </div>
                </form>
                {secrets['VTEX_ACCOUNT'] && (
                  <form action={resetPlatformAccountAction}>
                    <input type="hidden" name="storeId" value={storeId} />
                    <input type="hidden" name="adapterId" value="vtex" />
                    <button className="st-secondary" type="submit">Reset to default ({DEFAULT_VTEX_ACCOUNT})</button>
                  </form>
                )}
              </div>
            );
          })() : pageKey === 'kibo' && store.stack.adapter === 'kibo' ? (
            <KiboAccountPanel storeId={storeId} account={await storeAccount(storeId).catch(() => null)} />
          ) : pageKey === 'integrations' ? await (async () => {
            const { stacks } = await setupOptions();
            const stack = stacks.find((s) => s.id === store.stack.adapter);
            return (
              <IntegrationsPanel
                key={(store.stack.packages ?? []).join(',')}
                storeId={storeId}
                platformLabel={stack?.label ?? store.stack.adapter.toUpperCase()}
                packages={stack?.packages ?? []}
                selectedPackages={store.stack.packages ?? []}
              />
            );
          })() : pageKey === 'new-page' ? (
            <AiPageForm storeId={storeId} />
          ) : pageKey === 'theme' ? (() => {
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
                <ThemePatternEditor initialTheme={draft.theme} />
                <button className="st-submit" type="submit">Save to draft</button>
              </form>
            );
          })() : (
            <>
              <div className="st-panel">
                <div className="st-ai-bot__head">
                  <h2>{pageKey === 'header' ? 'Header' : pageKey === 'footer' ? 'Footer' : page?.title} sections</h2>
                  {page && page.type === 'content' && (
                    <form action={removePageAction}>
                      {hidden()}
                      <button type="submit" className="st-danger-btn">Delete page</button>
                    </form>
                  )}
                </div>
                {page && <p className="st-muted">Layout: {page.layout}</p>}
                <ol className="st-sections">
                  {sections.map((s, i) => (
                    <li key={s.id} className={s.id === q.section ? 'is-active' : ''}>
                      <Link href={editUrl(s.id === q.section ? { page: pageKey } : { page: pageKey, section: s.id })} className="st-sections__name">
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
                    {Object.keys(ADDABLE).filter((c) => !c.startsWith('cms-') || hasCms).map((c) => <option key={c} value={c}>{componentRegistry[c]?.label ?? c}</option>)}
                  </select>
                  <button className="st-secondary" type="submit">Add section</button>
                </form>
              </div>

              {page && <AiSectionBot storeId={storeId} pageKey={pageKey} />}

              {selected && (
                <form action={updateSectionAction} className="st-panel st-section-editor" id="section-editor">
                  {q.sync === '1' && <ScrollIntoView key={selected.id} targetId="section-editor" />}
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
                    if (f.key === 'imageUrl') {
                      return (
                        <ImageField
                          key={`${selected.id}.${f.key}`}
                          name={`prop.${f.key}`}
                          label={label(f.key)}
                          defaultValue={String(value ?? '')}
                          defaultPreview={selected.component === 'hero' ? '/images/default-hero.svg' : '/images/default-spotlight.svg'}
                        />
                      );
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
              <PreviewFrame
                src={`${previewUrl}&embed=1`}
                reloadKey={`${q.notice ?? ''}-${q.t ?? ''}`}
                synced={q.sync === '1'}
                externalUrl={previewUrl}
                selectedSectionId={selected?.id}
              />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
