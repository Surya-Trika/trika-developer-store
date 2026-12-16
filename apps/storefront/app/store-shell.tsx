import type { CSSProperties, ReactNode } from 'react';
import type { CommerceAdapter } from '@trika/commerce-sdk';
import { SectionList, type RenderContext } from '@trika/components';
import type { SiteVersion, StoreConfig, Theme } from '@trika/page-schema';
import { getSessionUser } from '../lib/auth';
import { resolveSections, type RouteMatch } from '../lib/resolve';
import { adapters } from '../lib/stores';
import { connectStoreAction } from './studio/[storeId]/actions';

export function themeStyle(theme: Theme): CSSProperties {
  return {
    ['--ts-primary' as string]: theme.primary,
    ['--ts-accent' as string]: theme.accent,
    ['--ts-bg' as string]: theme.background,
    ['--ts-text' as string]: theme.text,
    ['--ts-radius' as string]: `${theme.radius}px`,
    ['--ts-font' as string]:
      theme.font === 'serif' ? 'Georgia, "Times New Roman", serif' : 'system-ui, -apple-system, "Segoe UI", sans-serif',
  };
}

interface ShellProps {
  store: StoreConfig;
  site: SiteVersion;
  adapter: CommerceAdapter;
  match: RouteMatch | null;
  context: RenderContext;
  cartId: string | undefined;
  preview?: boolean;
  children: ReactNode;
}

/** The store's theme, header and footer around any page, including checkout and order pages. */
export async function StoreShell({ store, site, adapter, match, context, cartId, preview, children }: ShellProps) {
  const isEmbed = context.searchParams?.['embed'] === '1';
  const [header, footer, sessionUser] = await Promise.all([
    resolveSections(site.chrome.header, adapter, match, context.searchParams, cartId),
    resolveSections(site.chrome.footer, adapter, match, context.searchParams, cartId),
    !isEmbed ? getSessionUser() : Promise.resolve(null),
  ]);
  const showEditorBar = !isEmbed && (preview || Boolean(sessionUser));
  return (
    <div className="ts-site" style={themeStyle(site.theme)} data-store={store.id} data-site-version={site.version}>
      {showEditorBar && (
        <div className="ts-preview-bar">
          {preview ? 'Preview of unpublished changes' : `Live store (${store.name})`} ·{' '}
          <a href={`/studio/${store.id}/edit`} target="_top">Back to the editor</a>
        </div>
      )}
      <SectionList items={header} context={context} />
      <main className="ts-main">{children}</main>
      <SectionList items={footer} context={context} />
    </div>
  );
}

export function NotConnected({
  store,
  message,
  returnTo,
}: {
  store: StoreConfig;
  message: string;
  returnTo?: string;
}) {
  const info = adapters.list().find((a) => a.id === store.stack.adapter);
  const settings = info?.settings ?? [];

  return (
    <main className="ts-setup-error">
      <h1>Connect {store.name} ({info?.label ?? store.stack.adapter})</h1>
      <p>{message}</p>
      {settings.length > 0 ? (
        <form action={connectStoreAction} className="st-step" style={{ marginTop: 18 }}>
          <input type="hidden" name="storeId" value={store.id} />
          <input type="hidden" name="adapterId" value={store.stack.adapter} />
          <input type="hidden" name="returnTo" value={returnTo ?? `/?store=${store.id}`} />
          <div className="st-connect__grid">
            {settings.map((f) => (
              <label key={f.key} className="st-field">
                <span>
                  {f.label}
                  {!f.required && <small> (optional)</small>}
                </span>
                <input
                  name={`cred.${f.key}`}
                  type={f.secret ? 'password' : 'text'}
                  required={f.required}
                  placeholder={f.key === 'VTEX_ACCOUNT' ? 'e.g. mystore' : f.key}
                />
              </label>
            ))}
          </div>
          <button type="submit" className="st-submit">Connect &amp; load store</button>
        </form>
      ) : (
        <p>Add the missing values to the environment and reload.</p>
      )}
    </main>
  );
}
