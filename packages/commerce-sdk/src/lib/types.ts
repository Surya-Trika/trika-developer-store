/**
 * Common commerce model. Every adapter maps its platform's data into these
 * types; nothing above the SDK ever sees VTEX or Kibo field names.
 */

export interface Money {
  amount: number;
  currency: string;
}

export interface Image {
  url: string;
  alt: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  brand?: string;
  description?: string;
  price: Money;
  listPrice?: Money;
  images: Image[];
  inStock: boolean;
  categoryIds: string[];
  /** The id passed to addToCart (SKU on VTEX, product code on Kibo). */
  defaultVariantId: string;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  parentId?: string;
}

export interface FacetValue {
  value: string;
  label: string;
  count: number;
}

export interface Facet {
  key: string;
  label: string;
  values: FacetValue[];
}

export type SortOption = 'relevance' | 'price-asc' | 'price-desc' | 'name-asc' | 'newest';

export interface ProductQuery {
  categorySlug?: string;
  collection?: string;
  text?: string;
  filters?: Record<string, string[]>;
  sort?: SortOption;
  page?: number;
  pageSize?: number;
}

export interface ProductList {
  items: Product[];
  total: number;
  page: number;
  pageSize: number;
  facets: Facet[];
}

export interface CartLine {
  id: string;
  productId: string;
  name: string;
  image?: Image;
  quantity: number;
  unitPrice: Money;
  total: Money;
}

export interface Cart {
  id: string;
  lines: CartLine[];
  subtotal: Money;
  itemCount: number;
}

export interface Address {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  postalCode: string;
  country: string;
  phone?: string;
}

export interface CheckoutDetails {
  email: string;
  shippingAddress: Address;
  /** Payment method id chosen at checkout, e.g. card, upi, cash-on-delivery. */
  paymentMethod: string;
}

export type OrderStatus = 'placed' | 'processing' | 'shipped' | 'cancelled';

export interface Order {
  id: string;
  number: string;
  status: OrderStatus;
  createdAt: string;
  email: string;
  shippingAddress: Address;
  paymentMethod: string;
  lines: CartLine[];
  subtotal: Money;
  shipping: Money;
  total: Money;
}
