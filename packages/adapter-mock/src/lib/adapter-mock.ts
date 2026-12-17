import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  AccountExistsError,
  InvalidCredentialsError,
  money,
  type AdapterInfo,
  type Cart,
  type CheckoutDetails,
  type CommerceAdapter,
  type Order,
  type Facet,
  type ProductList,
  type ProductQuery,
  type ShopperAuth,
} from '@trika/commerce-sdk';
import { categories, products, type MockProduct } from './catalog';

export const mockAdapterInfo: AdapterInfo = {
  id: 'mock',
  label: 'Trika Technologies',
  settings: [],
};

/**
 * Carts live in memory per server process; good enough for demos and tests.
 * Kept on globalThis because Next.js bundles route handlers and pages
 * separately, and each bundle would otherwise get its own empty map.
 */
const globalCarts = globalThis as typeof globalThis & { __trikaMockCarts?: Map<string, Cart> };
const carts = (globalCarts.__trikaMockCarts ??= new Map<string, Cart>());
const globalOrders = globalThis as typeof globalThis & { __trikaMockOrders?: Map<string, Order> };
const orders = (globalOrders.__trikaMockOrders ??= new Map<string, Order>());

/** Demo shopper accounts, in memory like carts: cleared when the server restarts. Passwords are scrypt-hashed. */
interface MockAccount { id: string; email: string; firstName: string; lastName: string; salt: string; hash: string }
const globalAccounts = globalThis as typeof globalThis & { __trikaMockAccounts?: Map<string, MockAccount> };
const accounts = (globalAccounts.__trikaMockAccounts ??= new Map<string, MockAccount>());
const hashPassword = (password: string, salt: string) => scryptSync(password, salt, 32).toString('hex');
const DAY = 24 * 60 * 60 * 1000;
const authFor = (a: MockAccount): ShopperAuth => ({
  customerId: a.id,
  email: a.email,
  firstName: a.firstName,
  lastName: a.lastName,
  accessToken: randomUUID(),
  accessTokenExpiresAt: Date.now() + DAY,
  refreshToken: randomUUID(),
  refreshTokenExpiresAt: Date.now() + 30 * DAY,
});

/** Flat demo shipping: free over 100, otherwise 7.50. */
const SHIPPING_FREE_FROM = 100;
const SHIPPING_FEE = 7.5;

function toProduct(p: MockProduct) {
  // Strip mock-only fields so callers get the plain common model.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { collections, createdOrder, ...product } = p;
  return product;
}

function buildFacets(items: MockProduct[]): Facet[] {
  const count = (key: (p: MockProduct) => string) => {
    const map = new Map<string, number>();
    items.forEach((p) => map.set(key(p), (map.get(key(p)) ?? 0) + 1));
    return [...map.entries()].map(([value, n]) => ({ value, label: value, count: n }));
  };
  return [{ key: 'brand', label: 'Brand', values: count((p) => p.brand ?? 'Other') }];
}

function recalc(cart: Cart): Cart {
  const currency = cart.lines[0]?.unitPrice.currency ?? 'USD';
  const subtotal = cart.lines.reduce((sum, l) => sum + l.total.amount, 0);
  return {
    ...cart,
    subtotal: money(subtotal, currency),
    itemCount: cart.lines.reduce((n, l) => n + l.quantity, 0),
  };
}

function requireCart(cartId: string): Cart {
  const cart = carts.get(cartId);
  if (!cart) throw new Error(`Cart ${cartId} not found`);
  return cart;
}

export function createMockAdapter(): CommerceAdapter {
  return {
    info: mockAdapterInfo,

    async getProduct(slug) {
      const p = products.find((x) => x.slug === slug);
      return p ? toProduct(p) : null;
    },

    async listProducts(query: ProductQuery): Promise<ProductList> {
      const page = query.page ?? 1;
      const pageSize = query.pageSize ?? 12;
      let items = [...products];

      if (query.categorySlug) {
        const cat = categories.find((c) => c.slug === query.categorySlug);
        items = cat ? items.filter((p) => p.categoryIds.includes(cat.id)) : [];
      }
      if (query.collection) items = items.filter((p) => p.collections.includes(query.collection as string));
      if (query.text) {
        const t = query.text.toLowerCase();
        items = items.filter((p) => p.name.toLowerCase().includes(t) || p.brand?.toLowerCase().includes(t));
      }
      const facets = buildFacets(items);
      const brands = query.filters?.['brand'];
      if (brands?.length) items = items.filter((p) => brands.includes(p.brand ?? ''));

      switch (query.sort) {
        case 'price-asc': items.sort((a, b) => a.price.amount - b.price.amount); break;
        case 'price-desc': items.sort((a, b) => b.price.amount - a.price.amount); break;
        case 'name-asc': items.sort((a, b) => a.name.localeCompare(b.name)); break;
        case 'newest': items.sort((a, b) => b.createdOrder - a.createdOrder); break;
      }

      const start = (page - 1) * pageSize;
      return {
        items: items.slice(start, start + pageSize).map(toProduct),
        total: items.length,
        page,
        pageSize,
        facets,
      };
    },

    async listCategories() {
      return categories;
    },

    async getCategory(slug) {
      return categories.find((c) => c.slug === slug) ?? null;
    },

    async getCart(cartId) {
      return carts.get(cartId) ?? null;
    },

    async createCart() {
      const cart: Cart = { id: crypto.randomUUID(), lines: [], subtotal: money(0, 'USD'), itemCount: 0 };
      carts.set(cart.id, cart);
      return cart;
    },

    async addToCart(cartId, productId, quantity) {
      const cart = requireCart(cartId);
      const p = products.find((x) => x.defaultVariantId === productId);
      if (!p) throw new Error(`Product ${productId} not found`);
      const existing = cart.lines.find((l) => l.productId === productId);
      const lines = existing
        ? cart.lines.map((l) =>
            l === existing
              ? { ...l, quantity: l.quantity + quantity, total: money(l.unitPrice.amount * (l.quantity + quantity), l.unitPrice.currency) }
              : l,
          )
        : [
            ...cart.lines,
            {
              id: crypto.randomUUID(),
              productId,
              name: p.name,
              image: p.images[0],
              quantity,
              unitPrice: p.price,
              total: money(p.price.amount * quantity, p.price.currency),
            },
          ];
      const updated = recalc({ ...cart, lines });
      carts.set(cartId, updated);
      return updated;
    },

    async updateCartLine(cartId, lineId, quantity) {
      const cart = requireCart(cartId);
      const lines = cart.lines
        .map((l) => (l.id === lineId ? { ...l, quantity, total: money(l.unitPrice.amount * quantity, l.unitPrice.currency) } : l))
        .filter((l) => l.quantity > 0);
      const updated = recalc({ ...cart, lines });
      carts.set(cartId, updated);
      return updated;
    },

    async removeCartLine(cartId, lineId) {
      return this.updateCartLine(cartId, lineId, 0);
    },

    async placeOrder(cartId: string, details: CheckoutDetails): Promise<Order> {
      const cart = requireCart(cartId);
      if (cart.lines.length === 0) throw new Error('The cart is empty');
      const currency = cart.subtotal.currency;
      const shipping = cart.subtotal.amount >= SHIPPING_FREE_FROM ? 0 : SHIPPING_FEE;
      const order: Order = {
        id: crypto.randomUUID(),
        number: `TDS-${String(orders.size + 1001)}`,
        status: 'placed',
        createdAt: new Date().toISOString(),
        email: details.email,
        shippingAddress: details.shippingAddress,
        paymentMethod: details.paymentMethod,
        lines: cart.lines,
        subtotal: cart.subtotal,
        shipping: money(shipping, currency),
        total: money(cart.subtotal.amount + shipping, currency),
      };
      orders.set(order.id, order);
      carts.delete(cartId);
      return order;
    },

    async getOrder(orderId: string) {
      return orders.get(orderId) ?? null;
    },

    async listOrders() {
      return [...orders.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async signIn(email, password) {
      const account = accounts.get(email.trim().toLowerCase());
      // Hash even when the email is unknown, so timing does not reveal which emails have accounts.
      const expected = Buffer.from(account?.hash ?? hashPassword('x', 'unknown'), 'hex');
      const actual = Buffer.from(hashPassword(password, account?.salt ?? 'unknown'), 'hex');
      if (!account || !timingSafeEqual(expected, actual)) throw new InvalidCredentialsError();
      return authFor(account);
    },

    async register({ email, password, firstName, lastName }) {
      const key = email.trim().toLowerCase();
      if (accounts.has(key)) throw new AccountExistsError();
      const salt = randomBytes(16).toString('hex');
      const account = { id: `cust-${accounts.size + 1001}`, email: key, firstName, lastName, salt, hash: hashPassword(password, salt) };
      accounts.set(key, account);
      return authFor(account);
    },

    async signOut() {
      // Demo tokens are not stored, so there is nothing to revoke.
    },

    /** Demo dealers, so the store locator can be tried without a platform. */
    async listLocations() {
      return [
        { id: 'demo-jax', name: 'Demo Dealer Jacksonville', address: '2810 Port Jacksonville Pkwy, Jacksonville, FL 32226', phone: '+1 800 555 0101', lat: 30.41, lng: -81.55 },
        { id: 'demo-atl', name: 'Demo Dealer Atlanta', address: '100 Peachtree St NW, Atlanta, GA 30303', phone: '+1 800 555 0102', lat: 33.76, lng: -84.39 },
        { id: 'demo-dal', name: 'Demo Dealer Dallas', address: '500 Main St, Dallas, TX 75202', phone: '+1 800 555 0103', lat: 32.78, lng: -96.8 },
      ];
    },

    async ping() {
      return;
    },
  };
}
