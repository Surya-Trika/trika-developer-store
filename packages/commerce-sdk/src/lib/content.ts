/**
 * Content from a headless CMS (promo bar, footer, category banners), kept apart
 * from the catalog: a store can take its products from one platform and its
 * marketing content from a CMS.
 */

export interface ContentLink {
  label: string;
  url: string;
  newTab: boolean;
}

export interface PromoBarContent {
  /** Plain text shown before the marketing links, e.g. "Shipping offers". */
  text?: string;
  links: ContentLink[];
  /** Short links on the right, e.g. "Find a dealer". */
  utilityLinks: ContentLink[];
  phoneLabel?: string;
  phoneNumber?: string;
  backgroundColor?: string;
  textColor?: string;
}

export interface FooterContent {
  linkGroups: { heading: string; links: ContentLink[] }[];
  socialHeading?: string;
  socialLinks: { network: string; url: string }[];
  help?: { heading?: string; callText?: string; phoneNumber?: string; hours?: string; fax?: string };
  copyright?: { text?: string; address?: string; trademark?: string; legalLinks: ContentLink[] };
}

export interface CategoryBanner {
  id: string;
  /** Category code, slug or id the banner belongs to. */
  categoryCode: string;
  position: 'top' | 'bottom';
  kind: 'image' | 'html';
  imageUrl?: string;
  altText?: string;
  linkUrl?: string;
  html?: string;
  sortOrder: number;
}

/** A promo tile shown in a top-level category's mega-menu dropdown. */
export interface MegaMenuPromo {
  id: string;
  /** Category code, slug or id of the top-level category. */
  categoryCode: string;
  kind: 'image' | 'html';
  imageUrl?: string;
  altText?: string;
  linkUrl?: string;
  html?: string;
}

/** Storefront wording managed in the CMS. Missing labels fall back to the storefront's defaults. */
export interface StoreLabels {
  itemNumber?: string;
  inStock?: string;
  outOfStock?: string;
}

/** Map settings for the dealer / store locator. */
export interface MapSettings {
  apiKey?: string;
  center: { lat: number; lng: number };
  zoom: number;
  pinIconUrl?: string;
  pageSize: number;
}

/** What a CMS integration provides. Each method returns null or [] when nothing is published. */
export interface ContentSource {
  readonly id: string;
  readonly label: string;
  getPromoBar(): Promise<PromoBarContent | null>;
  getFooter(): Promise<FooterContent | null>;
  /** Banners for any of the given category keys (code, slug or id), sorted. */
  getCategoryBanners(categoryKeys: string[]): Promise<CategoryBanner[]>;
  getMegaMenuPromos(): Promise<MegaMenuPromo[]>;
  getLabels(): Promise<StoreLabels | null>;
  getMapSettings(): Promise<MapSettings | null>;
}
