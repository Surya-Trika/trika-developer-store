import 'server-only';
import type { ResolvedSection } from '@trika/components';
import type { Page, Section, SiteVersion, StoreConfig } from '@trika/page-schema';
import { api, seg } from './api';

export interface RouteMatch {
  page: Page;
  categorySlug?: string;
  productSlug?: string;
}


/** Maps a URL to one of the site's pages, honouring the pages the store selected. */
export function matchRoute(slug: string[], site: SiteVersion, store: StoreConfig): RouteMatch | null {
  const byType = (type: Page['type']) =>
    store.pages.includes(type) ? site.pages.find((p) => p.type === type) : undefined;
  const [first, second, ...rest] = slug;

  let match: RouteMatch | null = null;
  if (!first) match = byType('home') ? { page: byType('home') as Page } : null;
  else if (first === 'c' && !rest.length) {
    match = byType('plp') ? { page: byType('plp') as Page, categorySlug: second && second !== 'all' ? second : undefined } : null;
  }
  else if (first === 'p' && second && !rest.length) match = byType('pdp') ? { page: byType('pdp') as Page, productSlug: second } : null;
  else if (first === 'cart' && !second) match = byType('cart') ? { page: byType('cart') as Page } : null;
  else if (first === 'search' && !second) {
    const page = byType('search') ?? byType('plp');
    match = page ? { page } : null;
  } else if (store.pages.includes('content')) {
    const pathname = `/${slug.join('/')}`;
    const page = site.pages.find((p) => p.type === 'content' && p.path === pathname);
    match = page ? { page } : null;
  }
  return match;
}

/**
 * Fetches the data every section is bound to (products, cart, CMS content).
 * One call to the catalog service per section list; it shares identical
 * lookups and keeps one failing section from taking the page down.
 */
export async function resolveSections(
  sections: Section[],
  adapter: { readonly storeId: string },
  match: RouteMatch | null,
  params: Record<string, string | undefined>,
  cartId: string | undefined,
): Promise<ResolvedSection[]> {
  if (!sections.length) return [];
  return api.post<ResolvedSection[]>(`/catalog/stores/${seg(adapter.storeId)}/sections/resolve`, {
    sections,
    match: match ? { categorySlug: match.categorySlug, productSlug: match.productSlug } : null,
    params: Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)),
    cartId,
  });
}
