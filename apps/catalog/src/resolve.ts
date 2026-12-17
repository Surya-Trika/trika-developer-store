import type { CommerceAdapter, ContentSource, ProductQuery, SortOption } from '@trika/commerce-sdk';
import type { ResolvedSection, SectionData } from '@trika/components';
import type { Page, Section, SiteVersion, StoreConfig } from '@trika/page-schema';

export interface RouteMatch {
  page: Page;
  categorySlug?: string;
  productSlug?: string;
}

const SORTS: SortOption[] = ['relevance', 'price-asc', 'price-desc', 'name-asc', 'newest'];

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

/** Turns URL search params into a product query for listing sections. */
export function listingQuery(match: RouteMatch, params: Record<string, string | undefined>, limit: number): ProductQuery {
  const filters: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(params)) {
    if (key.startsWith('f.') && value) filters[key.slice(2)] = [value];
  }
  const sort = SORTS.find((s) => s === params['sort']);
  return {
    categorySlug: match.categorySlug,
    text: params['q'] || undefined,
    filters,
    sort,
    page: Math.max(1, Number(params['page']) || 1),
    pageSize: limit,
  };
}

/**
 * Fetches the catalog data each section is bound to. Runs on every request;
 * identical lookups within one request are shared.
 */
export async function resolveSections(
  sections: Section[],
  adapter: CommerceAdapter,
  match: RouteMatch | null,
  params: Record<string, string | undefined>,
  cartId: string | undefined,
  cms: ContentSource | null = null,
): Promise<ResolvedSection[]> {
  const memo = new Map<string, Promise<SectionData>>();
  const once = (key: string, load: () => Promise<SectionData>) => {
    if (!memo.has(key)) memo.set(key, load());
    return memo.get(key) as Promise<SectionData>;
  };

  const resolveOne = async (section: Section): Promise<SectionData> => {
    const b = section.data;
    if (!b) return { kind: 'none' };
    switch (b.source) {
      case 'collection':
      case 'category':
      case 'search': {
        const query: ProductQuery = {
          collection: b.source === 'collection' ? b.value : undefined,
          categorySlug: b.source === 'category' ? b.value : undefined,
          text: b.source === 'search' ? b.value : undefined,
          pageSize: b.limit,
        };
        return once(JSON.stringify(query), async () => ({ kind: 'products', list: await adapter.listProducts(query), query }));
      }
      case 'route-category': {
        if (!match) return { kind: 'none' };
        const query = listingQuery(match, params, b.limit);
        return once(JSON.stringify(query), async () => ({ kind: 'products', list: await adapter.listProducts(query), query }));
      }
      case 'route-product':
        return once(`product:${match?.productSlug}`, async () => ({
          kind: 'product',
          product: match?.productSlug ? await adapter.getProduct(match.productSlug) : null,
        }));
      case 'cart':
        return once('cart', async () => ({ kind: 'cart', cart: cartId ? await adapter.getCart(cartId) : null }));
      case 'categories':
        return once('categories', async () => ({ kind: 'categories', categories: await adapter.listCategories() }));
      case 'cms-promo-bar':
        return once('cms-promo', async () => ({ kind: 'cms-promo-bar', promo: cms ? await cms.getPromoBar() : null }));
      case 'cms-footer':
        return once('cms-footer', async () => ({ kind: 'cms-footer', footer: cms ? await cms.getFooter() : null }));
      case 'cms-category-banners': {
        const slug = match?.categorySlug;
        if (!cms || !slug) return { kind: 'cms-category-banners', banners: [] };
        return once(`cms-banners:${slug}`, async () => {
          // CMS entries may name the category by code, slug or id.
          const category = await adapter.getCategory(slug).catch(() => null);
          return { kind: 'cms-category-banners', banners: await cms.getCategoryBanners([slug, category?.id ?? '', category?.slug ?? '']) };
        });
      }
      case 'cms-mega-menu':
        return once('cms-mega-menu', async () => {
          const [categories, promos] = await Promise.all([
            adapter.listCategories(),
            cms ? cms.getMegaMenuPromos().catch((error) => { console.error('CMS mega-menu promos failed', error); return []; }) : [],
          ]);
          return { kind: 'cms-mega-menu', categories, promos };
        });
      case 'store-locator':
        return once('store-locator', async () => {
          const [map, locations] = await Promise.all([
            cms ? cms.getMapSettings().catch((error) => { console.error('CMS map settings failed', error); return null; }) : null,
            adapter.listLocations ? adapter.listLocations() : [],
          ]);
          // The CMS key wins; NEXT_PUBLIC_GOOGLE_MAPS_API_KEY is the fallback (also for stores without a CMS).
          const apiKey = map?.apiKey ?? (process.env['NEXT_PUBLIC_GOOGLE_MAPS_API_KEY'] || undefined);
          const settings = map ?? (apiKey ? { center: { lat: 39.8, lng: -98.6 }, zoom: 4, pageSize: 10 } : null);
          return { kind: 'store-locator', map: settings && { ...settings, apiKey }, locations };
        });
    }
  };

  return Promise.all(
    sections.map(async (section) => {
      try {
        return { section, data: await resolveOne(section) };
      } catch (error) {
        // One failing section must not take the whole page down.
        console.error(`Section "${section.id}" failed to load data`, error);
        return { section, data: { kind: 'none' } as SectionData };
      }
    }),
  );
}
