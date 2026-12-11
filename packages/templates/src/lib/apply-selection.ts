import type { Page, Section, StoreConfig, Template } from '@trika/page-schema';

const LISTING_TYPES = new Set(['plp', 'search']);

const filtersSection = (limit: number): Section => ({
  id: 'filters',
  component: 'facet-filters',
  props: { heading: 'Filter' },
  data: { source: 'route-category', limit },
  slot: 'sidebar',
});

/** Applies the chosen listing layout and columns to a PLP or search page. */
function applyListingLayout(page: Page, layout: StoreConfig['layout']): Page {
  const listing = page.sections.find((s) => s.component === 'product-listing');
  const limit = listing?.data?.source === 'route-category' ? listing.data.limit : 12;
  let sections = page.sections
    .filter((s) => s.component !== 'facet-filters')
    .map((s) => (s.component === 'product-listing' ? { ...s, props: { ...s.props, columns: layout.columns } } : s));
  if (layout.plp === 'sidebar') sections = [filtersSection(limit), ...sections];
  return { ...page, layout: layout.plp, sections };
}

/**
 * Turns a template into the store's site: keeps only the pages the client
 * selected (and chosen content pages), and applies the listing layout.
 */
export function applySelection(
  template: Pick<Template, 'pages'>,
  store: Pick<StoreConfig, 'pages' | 'contentPages' | 'layout'>,
): Page[] {
  return template.pages
    .filter((p) => (p.type === 'content' ? store.pages.includes('content') && store.contentPages.includes(p.id) : store.pages.includes(p.type)))
    .map((p) => (LISTING_TYPES.has(p.type) ? applyListingLayout(p, store.layout) : p));
}
