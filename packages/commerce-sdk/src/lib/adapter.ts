import type { Cart, Category, Product, ProductList, ProductQuery } from './types';

/** Credentials and settings an adapter needs; values come from env or the store config. */
export type AdapterSettings = Record<string, string | undefined>;

/** Describes an adapter so the setup wizard can list it as a stack option. */
export interface AdapterInfo {
  /** Stable id used in store configs, e.g. "vtex", "kibo". */
  id: string;
  label: string;
  /** Settings the wizard asks for when connecting the store. */
  settings: { key: string; label: string; secret?: boolean; required: boolean }[];
}

/**
 * The one interface every commerce platform implements.
 * Methods a platform cannot support should throw NotSupportedError.
 */
export interface CommerceAdapter {
  readonly info: AdapterInfo;
  getProduct(slug: string): Promise<Product | null>;
  listProducts(query: ProductQuery): Promise<ProductList>;
  listCategories(): Promise<Category[]>;
  getCategory(slug: string): Promise<Category | null>;
  getCart(cartId: string): Promise<Cart | null>;
  createCart(): Promise<Cart>;
  addToCart(cartId: string, productId: string, quantity: number): Promise<Cart>;
  updateCartLine(cartId: string, lineId: string, quantity: number): Promise<Cart>;
  removeCartLine(cartId: string, lineId: string): Promise<Cart>;
}

export type AdapterFactory = (settings: AdapterSettings) => CommerceAdapter;

export class NotSupportedError extends Error {
  constructor(adapterId: string, feature: string) {
    super(`${feature} is not supported by the ${adapterId} adapter`);
    this.name = 'NotSupportedError';
  }
}

export class AdapterConfigError extends Error {
  constructor(adapterId: string, missing: string[]) {
    super(`The ${adapterId} adapter is missing settings: ${missing.join(', ')}`);
    this.name = 'AdapterConfigError';
  }
}

/** Throws AdapterConfigError when required settings are empty. */
export function requireSettings(info: AdapterInfo, settings: AdapterSettings): void {
  const missing = info.settings
    .filter((s) => s.required && !settings[s.key])
    .map((s) => s.key);
  if (missing.length) throw new AdapterConfigError(info.id, missing);
}
