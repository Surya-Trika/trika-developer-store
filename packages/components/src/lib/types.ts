import type { ReactNode } from 'react';
import type { z } from 'zod';
import type {
  Cart,
  Category,
  CategoryBanner,
  FooterContent,
  MapSettings,
  MegaMenuPromo,
  Product,
  ProductList,
  ProductQuery,
  PromoBarContent,
  StoreLabels,
  StoreLocation,
} from '@trika/commerce-sdk';
import type { DataBinding } from '@trika/page-schema';

/** Catalog data the storefront resolves for a section before rendering it. */
export type SectionData =
  | { kind: 'products'; list: ProductList; query: ProductQuery }
  | { kind: 'product'; product: Product | null }
  | { kind: 'cart'; cart: Cart | null }
  | { kind: 'categories'; categories: Category[] }
  | { kind: 'cms-promo-bar'; promo: PromoBarContent | null }
  | { kind: 'cms-footer'; footer: FooterContent | null }
  | { kind: 'cms-category-banners'; banners: CategoryBanner[] }
  | { kind: 'cms-mega-menu'; categories: Category[]; promos: MegaMenuPromo[] }
  | { kind: 'store-locator'; map: MapSettings | null; locations: StoreLocation[] }
  | { kind: 'none' };

/** Request details a component may need (current path, query string). */
export interface RenderContext {
  storeId?: string;
  storeName: string;
  shopperName?: string;
  preview?: boolean;
  path: string;
  searchParams: Record<string, string | undefined>;
  /** Wording from the store's CMS (stock labels, item number). */
  labels?: StoreLabels;
  /** Hosts CMS HTML may load scripts from (https only). Empty: CMS HTML runs no scripts. */
  cmsScriptHosts?: string[];
}

export interface RenderArgs<P> {
  props: P;
  data: SectionData;
  context: RenderContext;
}

export interface ComponentDefinition<S extends z.ZodType = z.ZodType> {
  label: string;
  description: string;
  /** Schema for the props a merchant can edit in the page builder. */
  props: S;
  /** Data sources this component can be bound to; empty = no catalog data. */
  data: DataBinding['source'][];
  render: (args: RenderArgs<z.infer<S>>) => ReactNode | Promise<ReactNode>;
}

/** Helper that keeps prop types inferred from the schema. */
export function defineComponent<S extends z.ZodType>(def: ComponentDefinition<S>): ComponentDefinition<S> {
  return def;
}
