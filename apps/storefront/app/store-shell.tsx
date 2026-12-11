import type { CSSProperties, ReactNode } from 'react';
import type { CommerceAdapter } from '@trika/commerce-sdk';
import { SectionList, type RenderContext } from '@trika/components';
import type { SiteVersion, StoreConfig, Theme } from '@trika/page-schema';
import { resolveSections, type RouteMatch } from '../lib/resolve';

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
  const [header, footer] = await Promise.all([
    resolveSections(site.chrome.header, adapter, match, context.searchParams, cartId),
    resolveSections(site.chrome.footer, adapter, match, context.searchParams, cartId),
  ]);
  return (
    <div className="ts-site" style={themeStyle(site.theme)} data-store={store.id} data-site-version={site.version}>
      {preview && (
        <div className="ts-preview-bar">
          Preview of unpublished changes · <a href={`/studio/${store.id}/edit`}>Back to the editor</a>
        </div>
      )}
      <SectionList items={header} context={context} />
      <main className="ts-main">{children}</main>
      <SectionList items={footer} context={context} />
    </div>
  );
}

export function NotConnected({ store, message }: { store: StoreConfig; message: string }) {
  return (
    <main className="ts-setup-error">
      <h1>{store.name} is not connected yet</h1>
      <p>{message}</p>
      <p>Add the missing values to the environment and reload.</p>
    </main>
  );
}
