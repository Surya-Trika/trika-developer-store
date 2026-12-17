import type { ComponentDefinition } from './types';
import {
  announcementBar,
  bentoGrid,
  cartView,
  categoryTiles,
  contactDetails,
  facetFilters,
  faqList,
  featureStrip,
  hero,
  mediaSpotlight,
  newsletterBox,
  productDetail,
  productGrid,
  productListing,
  promoBanner,
  richText,
  siteFooter,
  siteHeader,
  statsBand,
  testimonials,
} from './sections';
import { cmsCategoryBanners, cmsFooter, cmsMegaMenu, cmsPromoBar, storeLocator } from './cms-sections';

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
  'bento-grid': bentoGrid,
  'feature-strip': featureStrip,
  testimonials,
  'stats-band': statsBand,
  'newsletter-box': newsletterBox,
  'media-spotlight': mediaSpotlight,
  'cms-promo-bar': cmsPromoBar,
  'cms-footer': cmsFooter,
  'cms-category-banners': cmsCategoryBanners,
  'cms-mega-menu': cmsMegaMenu,
  'store-locator': storeLocator,
} as Record<string, ComponentDefinition>;
