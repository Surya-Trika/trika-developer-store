import type {
  Cart,
  Category,
  CheckoutDetails,
  Order,
  Product,
  ProductList,
  ProductQuery,
  ShopperAuth,
  ShopperRegistration,
  StoreLocation,
} from './types';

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
  /**
   * A new, empty cart. `shopper` is the signed-in shopper, if any: platforms with
   * customer accounts (Kibo) make the cart theirs; others ignore it.
   */
  createCart(shopper?: ShopperAuth): Promise<Cart>;
  addToCart(cartId: string, productId: string, quantity: number): Promise<Cart>;
  updateCartLine(cartId: string, lineId: string, quantity: number): Promise<Cart>;
  removeCartLine(cartId: string, lineId: string): Promise<Cart>;

  /**
   * Checkout: an adapter either places orders itself (placeOrder + getOrder)
   * or hands the shopper to the platform's hosted checkout (hostedCheckoutUrl).
   */
  placeOrder?(cartId: string, details: CheckoutDetails): Promise<Order>;
  getOrder?(orderId: string): Promise<Order | null>;
  /** Newest first. Used by the Studio's orders view for the built-in OMS. */
  listOrders?(): Promise<Order[]>;
  /** Cheap call used to check that the connection settings work. */
  ping?(): Promise<void>;
  hostedCheckoutUrl?(cartId: string): string;
  /** Stores or dealers for the store locator. */
  listLocations?(): Promise<StoreLocation[]>;

  /**
   * Shopper accounts. An adapter that implements these signs shoppers in against
   * the platform's own customer accounts. Throw InvalidCredentialsError for a wrong
   * email or password and AccountExistsError when registering a taken email.
   */
  signIn?(email: string, password: string): Promise<ShopperAuth>;
  /** Requests a one-time access code (OTP) to be sent to the shopper's email. */
  requestSignInCode?(email: string): Promise<{ token: string }>;
  /** Verifies the one-time access code and signs the shopper in. */
  verifySignInCode?(email: string, code: string, token: string): Promise<ShopperAuth>;
  register?(input: ShopperRegistration): Promise<ShopperAuth>;
  /** Ends the session on the platform (revokes its tokens). */
  signOut?(auth: ShopperAuth): Promise<void>;
}

export type AdapterFactory = (settings: AdapterSettings) => CommerceAdapter;

export class NotSupportedError extends Error {
  constructor(adapterId: string, feature: string) {
    super(`${feature} is not supported by the ${adapterId} adapter`);
    this.name = 'NotSupportedError';
  }
}

export class InvalidCredentialsError extends Error {
  constructor() {
    super('The email or password is not correct');
    this.name = 'InvalidCredentialsError';
  }
}

export class AccountExistsError extends Error {
  constructor() {
    super('An account with this email already exists. Sign in instead.');
    this.name = 'AccountExistsError';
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
