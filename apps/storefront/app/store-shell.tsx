import type { CSSProperties, ReactNode } from 'react';
import Link from 'next/link';
import type { CommerceAdapter } from '@trika/commerce-sdk';
import { SectionList, type RenderContext } from '@trika/components';
import { fontStackFor, type SiteVersion, type StoreConfig, type Theme } from '@trika/page-schema';
import { getSessionUser, getShopperUser } from '../lib/auth';
import { cmsContext } from '../lib/cms';
import { resolveSections, type RouteMatch } from '../lib/resolve';
import { adapterInfos } from '../lib/stores';
import { connectStoreAction } from './studio/[storeId]/actions';
import { SearchDropdown } from './search-dropdown';
import { ShopperAuthModal } from './shopper-auth-modal';
import { canManageStore } from '../lib/studio-access';

export function themeStyle(theme: Theme): CSSProperties {
  return {
    ['--ts-primary' as string]: theme.primary,
    ['--ts-accent' as string]: theme.accent,
    ['--ts-bg' as string]: theme.background,
    ['--ts-text' as string]: theme.text,
    ['--ts-radius' as string]: `${theme.radius}px`,
    ['--ts-font' as string]: fontStackFor(theme.font),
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
  // Section data (catalog and CMS content) is resolved by the catalog service.
  const source = { storeId: store.id };
  const [header, footer, sessionUser, shopperUser, cmsCtx] = await Promise.all([
    resolveSections(site.chrome.header, source, match, context.searchParams, cartId),
    resolveSections(site.chrome.footer, source, match, context.searchParams, cartId),
    !isEmbed ? getSessionUser() : Promise.resolve(null),
    getShopperUser(store.id),
    context.labels || context.cmsScriptHosts ? Promise.resolve({}) : cmsContext(store),
  ]);
  const shellContext: RenderContext = { ...cmsCtx, ...context, shopperName: context.shopperName ?? shopperUser?.name };
  // The editor bar links into the Studio, so only someone who may manage this store sees it.
  const showEditorBar = !isEmbed && (preview || (await canManageStore(sessionUser, store.id)));
  return (
    <div className="ts-site" style={themeStyle(site.theme)} data-store={store.id} data-site-version={site.version}>
      {showEditorBar && (
        <div className="ts-preview-bar">
          {preview ? 'Preview of unpublished changes' : `Live store (${store.name})`} ·{' '}
          <a href={`/studio/${store.id}/edit`} target="_top">Back to the editor</a>
        </div>
      )}
      <SectionList items={header} context={shellContext} />
      <main className="ts-main">{children}</main>
      <SectionList items={footer} context={shellContext} />
      <ShopperAuthModal
        storeName={store.name}
        shopper={shopperUser ? { name: shopperUser.name, email: shopperUser.email } : null}
        options={(() => {
          const pkgs = store.stack.packages ?? [];
          const hasAuthChoice = pkgs.some((p) => p.startsWith('auth-'));
          const allowVtex = !hasAuthChoice || pkgs.includes('auth-vtex');
          return {
            accounts: allowVtex && Boolean(adapter.signIn),
            canRegister: allowVtex && Boolean(adapter.register),
            canOtp: allowVtex && Boolean(adapter.requestSignInCode),
            canGoogle: pkgs.includes('auth-google'),
          };
        })()}
      />
      <SearchDropdown />
    </div>
  );
}

export async function NotConnected({
  store,
  message,
  returnTo,
}: {
  store: StoreConfig;
  message: string;
  returnTo?: string;
}) {
  const info = (await adapterInfos().catch(() => [])).find((a) => a.id === store.stack.adapter);
  const settings = info?.settings ?? [];
  // Only someone who may manage the store can connect its platform account; visitors just see the message.
  const canConnect = await canManageStore(await getSessionUser(), store.id);

  return (
    <main className="ts-setup-error">
      <h1>Connect {store.name} ({info?.label ?? store.stack.adapter})</h1>
      <p>{message}</p>
      {!canConnect ? (
        <p>This store is not available right now. If it is yours, <Link href="/login">sign in to the Studio</Link> to connect it.</p>
      ) : settings.length > 0 ? (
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
