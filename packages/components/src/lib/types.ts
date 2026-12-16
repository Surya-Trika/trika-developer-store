import type { ReactNode } from 'react';
import type { z } from 'zod';
import type { Cart, Category, Product, ProductList, ProductQuery } from '@trika/commerce-sdk';
import type { DataBinding } from '@trika/page-schema';

/** Catalog data the storefront resolves for a section before rendering it. */
export type SectionData =
  | { kind: 'products'; list: ProductList; query: ProductQuery }
  | { kind: 'product'; product: Product | null }
  | { kind: 'cart'; cart: Cart | null }
  | { kind: 'categories'; categories: Category[] }
  | { kind: 'none' };

/** Request details a component may need (current path, query string). */
export interface RenderContext {
  storeId?: string;
  storeName: string;
  shopperName?: string;
  preview?: boolean;
  path: string;
  searchParams: Record<string, string | undefined>;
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
