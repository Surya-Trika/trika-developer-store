import type { ComponentDefinition } from './types';
import {
  announcementBar,
  cartView,
  contactDetails,
  faqList,
  categoryTiles,
  facetFilters,
  hero,
  productDetail,
  productGrid,
  productListing,
  promoBanner,
  richText,
  siteFooter,
  siteHeader,
} from './sections';

/**
 * The approved component registry. Pages may only use components listed here;
 * the key is the name stored in page JSON.
 */
export const componentRegistry: Record<string, ComponentDefinition> = {
  'announcement-bar': announcementBar,
  'site-header': siteHeader,
  hero,
  'category-tiles': categoryTiles,
  'product-grid': productGrid,
  'promo-banner': promoBanner,
  'rich-text': richText,
  'product-listing': productListing,
  'facet-filters': facetFilters,
  'product-detail': productDetail,
  'cart-view': cartView,
  'site-footer': siteFooter,
  'contact-details': contactDetails,
  'faq-list': faqList,
} as Record<string, ComponentDefinition>;
