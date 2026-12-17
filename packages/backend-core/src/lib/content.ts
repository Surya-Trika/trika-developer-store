import type { ContentSource, StoreLabels } from '@trika/commerce-sdk';
import { createKiboCms, kiboCmsInfo } from '@trika/adapter-kibo';
import type { Section, SiteVersion, StoreConfig } from '@trika/page-schema';

/**
 * The store's content CMS. Kibo stores read the Kibo CMS (Webiny) named by the
 * WEBINY_* env settings. One client per settings, kept across requests so its
 * short reply cache is shared.
 */
const clients = new Map<string, ContentSource>();

function kiboCmsSettings(): Record<string, string | undefined> | null {
  const settings = Object.fromEntries(kiboCmsInfo.settings.map((s) => [s.key, process.env[s.key]?.trim() || undefined]));
  return kiboCmsInfo.settings.every((s) => !s.required || settings[s.key]) ? settings : null;
}

export function isKiboCmsConfigured(): boolean {
  return kiboCmsSettings() !== null;
}

export function cmsFor(store: Pick<StoreConfig, 'stack'>): ContentSource | null {
  if (store.stack.adapter !== 'kibo') return null;
  const settings = kiboCmsSettings();
  if (!settings) return null;
  const key = JSON.stringify(settings);
  let client = clients.get(key);
  if (!client) {
    client = createKiboCms(settings);
    clients.set(key, client);
  }
  return client;
}

/** Hosts CMS HTML may load https scripts from (NEXT_PUBLIC_CMS_SCRIPT_HOSTS, comma or space separated). */
export function cmsScriptHosts(): string[] {
  return (process.env['NEXT_PUBLIC_CMS_SCRIPT_HOSTS'] ?? '')
    .split(/[\s,]+/)
    .map((h) => h.trim().replace(/^https:\/\//i, '').replace(/\/.*$/, ''))
    .filter(Boolean);
}

/** CMS wording and script hosts for a store's render context. Never fails a page: a CMS outage just means defaults. */
export async function cmsContext(store: Pick<StoreConfig, 'stack'>): Promise<{ labels?: StoreLabels; cmsScriptHosts?: string[] }> {
  const cms = cmsFor(store);
  if (!cms) return {};
  const labels = await cms.getLabels().catch((error) => {
    console.error('CMS labels failed', error);
    return null;
  });
  return { labels: labels ?? undefined, cmsScriptHosts: cmsScriptHosts() };
}

type SiteContent = Pick<SiteVersion, 'chrome' | 'pages'>;

/**
 * Wires the CMS into a site: promo bar above the header, a mega menu below it,
 * the CMS footer in place of the template footer, category banners above and
 * below listings, and a /dealer-locator page. Sections already present are kept,
 * so it is safe to run again. Each one stays an ordinary page-builder section.
 */
export function withCmsSections<T extends SiteContent>(site: T, store: Pick<StoreConfig, 'stack' | 'pages'>): T {
  if (!cmsFor(store)) return site;
  const section = (
    component: string,
    source: 'cms-promo-bar' | 'cms-footer' | 'cms-category-banners' | 'cms-mega-menu' | 'store-locator',
    props: Record<string, unknown> = {},
  ): Section => ({
    id: `${component}-${props['position'] ?? 'main'}`,
    component,
    props,
    data: { source },
    slot: 'main',
  });
  let header = site.chrome.header.some((s) => s.component === 'cms-promo-bar')
    ? site.chrome.header
    : [section('cms-promo-bar', 'cms-promo-bar'), ...site.chrome.header.filter((s) => s.component !== 'announcement-bar')];
  if (!header.some((s) => s.component === 'cms-mega-menu')) {
    // The mega menu shows the categories, so the header's own nav links are turned off.
    header = header.flatMap((s) =>
      s.component === 'site-header' ? [{ ...s, props: { ...s.props, showNav: false } }, section('cms-mega-menu', 'cms-mega-menu')] : [s],
    );
  }
  const footer = site.chrome.footer.some((s) => s.component === 'cms-footer')
    ? site.chrome.footer
    : [...site.chrome.footer.filter((s) => s.component !== 'site-footer'), section('cms-footer', 'cms-footer')];
  const pages = site.pages.map((p) =>
    p.type !== 'plp' || p.sections.some((s) => s.component === 'cms-category-banners')
      ? p
      : {
          ...p,
          sections: [
            section('cms-category-banners', 'cms-category-banners', { position: 'top' }),
            ...p.sections,
            section('cms-category-banners', 'cms-category-banners', { position: 'bottom' }),
          ],
        },
  );
  // The promo bar links to /dealer-locator: give content-enabled stores that page.
  if (store.pages.includes('content') && !pages.some((p) => p.path === '/dealer-locator')) {
    pages.push({
      id: 'dealer-locator',
      type: 'content',
      title: 'Find a dealer',
      path: '/dealer-locator',
      layout: 'full-width',
      sections: [section('store-locator', 'store-locator', { heading: 'Find a dealer' })],
    });
  }
  return { ...site, chrome: { ...site.chrome, header, footer }, pages };
}
