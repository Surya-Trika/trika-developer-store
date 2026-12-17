import { randomUUID } from 'node:crypto';
import {
  money,
  type AdapterInfo,
  type AdapterSettings,
  type Cart,
  type CartLine,
  type Category,
  type CheckoutDetails,
  type CommerceAdapter,
  type Order,
  type Product,
  type ProductList,
  type ProductQuery,
} from '@trika/commerce-sdk';
import { searchspringDummySearch, type SearchspringResult } from './searchspring-dummy';

/** Integrations offered under "Custom Integration". `available: false` = shown as coming soon. */
export const CUSTOM_PROVIDERS = [
  { id: 'searchspring', label: 'Searchspring', note: 'Search, merchandising & facets (demo data)', available: true },
  { id: 'rest', label: 'Custom REST API', note: 'Your own /products, /categories & /cart endpoints', available: true },
  { id: 'algolia', label: 'Algolia', note: 'Search & discovery', available: false },
  { id: 'constructor', label: 'Constructor', note: 'Product discovery', available: false },
] as const;

export type CustomProviderId = (typeof CUSTOM_PROVIDERS)[number]['id'];

export const customAdapterInfo: AdapterInfo = {
  id: 'custom',
  label: 'Custom Integration',
  settings: [
    { key: 'CUSTOM_PROVIDER', label: 'Integration', required: false },
    { key: 'SEARCHSPRING_SITE_ID', label: 'Searchspring site ID', required: false },
    { key: 'CUSTOM_API_URL', label: 'API Base URL', required: false },
    { key: 'CUSTOM_API_KEY', label: 'API Key / Bearer Token', secret: true, required: false },
    { key: 'CUSTOM_HEALTH_PATH', label: 'Health / Ping path', required: false },
    { key: 'CUSTOM_CURRENCY', label: 'Currency code', required: false },
  ],
};

/* ---- Built-in carts and orders (the custom stack uses the built-in checkout & OMS) ---- */

const store = globalThis as typeof globalThis & {
  __trikaCustomCarts?: Map<string, Cart>;
  __trikaCustomOrders?: Map<string, Order>;
};
const carts = (store.__trikaCustomCarts ??= new Map<string, Cart>());
const orders = (store.__trikaCustomOrders ??= new Map<string, Order>());

const SHIPPING_FREE_FROM = 100;
const SHIPPING_FEE = 7.5;

function recalc(cart: Cart, currency: string): Cart {
  const cur = cart.lines[0]?.unitPrice.currency ?? currency;
  return {
    ...cart,
    subtotal: money(cart.lines.reduce((sum, l) => sum + l.total.amount, 0), cur),
    itemCount: cart.lines.reduce((n, l) => n + l.quantity, 0),
  };
}

function requireCart(cartId: string): Cart {
  const cart = carts.get(cartId);
  if (!cart) throw new Error(`Cart ${cartId} not found`);
  return cart;
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* ---- Searchspring mapping ---- */

function fromSearchspring(r: SearchspringResult, currency: string): Product {
  const price = Number(r.price);
  const msrp = r.msrp ? Number(r.msrp) : undefined;
  return {
    id: r.uid,
    slug: slugify(r.name),
    name: r.name,
    brand: r.brand,
    description: r.description,
    price: money(price, currency),
    listPrice: msrp && msrp > price ? money(msrp, currency) : undefined,
    images: [{ url: r.imageUrl, alt: r.name }],
    inStock: r.ss_in_stock === '1',
    categoryIds: r.categories_hierarchy.map(slugify),
    defaultVariantId: r.uid,
  };
}

const SORT_MAP: Record<NonNullable<ProductQuery['sort']>, Record<string, 'asc' | 'desc'> | undefined> = {
  relevance: undefined,
  'price-asc': { price: 'asc' },
  'price-desc': { price: 'desc' },
  'name-asc': { name: 'asc' },
  newest: { ss_date_added: 'desc' },
};

/* ---- Custom REST mapping ---- */

interface RawProduct {
  id?: string | number;
  slug?: string;
  name?: string;
  title?: string;
  brand?: string;
  description?: string;
  price?: number | { amount?: number; currency?: string };
  image?: string;
  images?: (string | { url?: string; alt?: string })[];
  inStock?: boolean;
}

interface RawCategory {
  id?: string | number;
  slug?: string;
  name?: string;
  parentId?: string | number;
}

function fromRest(p: RawProduct, idx: number, currency: string): Product {
  const name = p.name || p.title || `Product ${idx + 1}`;
  const slug = p.slug || String(p.id ?? idx + 1);
  const amount = typeof p.price === 'number' ? p.price : (p.price?.amount ?? 0);
  const cur = typeof p.price === 'object' && p.price?.currency ? p.price.currency : currency;
  const images = (p.images ?? (p.image ? [p.image] : []))
    .map((i) => (typeof i === 'string' ? { url: i, alt: name } : { url: i.url ?? '', alt: i.alt ?? name }))
    .filter((i) => Boolean(i.url));
  return {
    id: String(p.id ?? slug),
    slug,
    name,
    brand: p.brand,
    description: p.description,
    price: money(amount, cur),
    images,
    inStock: p.inStock ?? true,
    categoryIds: [],
    defaultVariantId: String(p.id ?? slug),
  };
}

export function createCustomAdapter(settings: AdapterSettings): CommerceAdapter {
  const provider = (settings['CUSTOM_PROVIDER']?.trim() || 'searchspring') as CustomProviderId;
  const currency = settings['CUSTOM_CURRENCY']?.trim() || 'USD';
  const known = CUSTOM_PROVIDERS.find((p) => p.id === provider);
  if (!known || !known.available) throw new Error(`Custom integration "${provider}" is not available yet`);

  const baseUrl = settings['CUSTOM_API_URL']?.trim().replace(/\/+$/, '') ?? '';
  if (provider === 'rest' && !baseUrl) throw new Error('Enter the API Base URL for the Custom REST API integration');
  const apiKey = settings['CUSTOM_API_KEY']?.trim();
  const healthPath = settings['CUSTOM_HEALTH_PATH']?.trim() || '/health';

  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
      cache: 'no-store',
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Custom API ${res.status} on ${path}${text.trim() ? `: ${text.trim().slice(0, 140)}` : ''}`);
    return (text.trim() ? JSON.parse(text) : null) as T;
  }

  /* -- Catalog, per provider -- */

  async function listCategories(): Promise<Category[]> {
    if (provider === 'searchspring') {
      const res = await searchspringDummySearch({ resultsPerPage: 1 });
      const paths = res.facets.find((f) => f.field === 'categories_hierarchy')?.values.map((v) => v.value) ?? [];
      return paths.map((path) => {
        const parts = path.split('>');
        return {
          id: slugify(path),
          slug: slugify(path),
          name: parts[parts.length - 1] ?? path,
          parentId: parts.length > 1 ? slugify(parts.slice(0, -1).join('>')) : undefined,
        };
      });
    }
    try {
      const res = await call<RawCategory[] | { categories?: RawCategory[]; items?: RawCategory[] }>('/categories');
      const list = Array.isArray(res) ? res : (res?.categories ?? res?.items ?? []);
      return list.map((c, i) => ({
        id: String(c.id ?? i + 1),
        slug: c.slug || String(c.id ?? i + 1),
        name: c.name || `Category ${i + 1}`,
        parentId: c.parentId !== undefined ? String(c.parentId) : undefined,
      }));
    } catch {
      return [];
    }
  }

  async function listProducts(query: ProductQuery): Promise<ProductList> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 12;
    if (provider === 'searchspring') {
      const filters: Record<string, string[]> = { ...(query.filters ?? {}) };
      if (query.categorySlug) {
        const cat = (await listCategories()).find((c) => c.slug === query.categorySlug);
        if (!cat) return { items: [], total: 0, page, pageSize, facets: [] };
        // Category ids are slugified paths; find the matching path in the catalogue.
        const all = await searchspringDummySearch({ resultsPerPage: 1 });
        const path = all.facets.find((f) => f.field === 'categories_hierarchy')?.values.find((v) => slugify(v.value) === cat.id)?.value;
        if (path) filters['categories_hierarchy'] = [path];
      }
      if (query.collection) filters['ss_collections'] = [query.collection];
      const res = await searchspringDummySearch({
        q: query.text,
        page,
        resultsPerPage: pageSize,
        filters,
        sort: query.sort ? SORT_MAP[query.sort] : undefined,
      });
      return {
        items: res.results.map((r) => fromSearchspring(r, currency)),
        total: res.pagination.totalResults,
        page,
        pageSize,
        facets: res.facets
          .filter((f) => f.field === 'brand')
          .map((f) => ({ key: f.field, label: f.label, values: f.values.map(({ value, label, count }) => ({ value, label, count })) })),
      };
    }

    const sp = new URLSearchParams();
    if (query.categorySlug) sp.set('category', query.categorySlug);
    if (query.collection) sp.set('collection', query.collection);
    if (query.text) sp.set('q', query.text);
    sp.set('page', String(page));
    sp.set('limit', String(pageSize));
    const res = await call<RawProduct[] | { items?: RawProduct[]; products?: RawProduct[]; total?: number }>(`/products?${sp}`);
    const raw = Array.isArray(res) ? res : (res?.items ?? res?.products ?? []);
    const items = raw.map((p, i) => fromRest(p, i, currency));
    const total = !Array.isArray(res) && typeof res?.total === 'number' ? res.total : items.length;
    return { items, total, page, pageSize, facets: [] };
  }

  async function getProduct(slug: string): Promise<Product | null> {
    if (provider === 'searchspring') {
      const all = await searchspringDummySearch({ resultsPerPage: 500 });
      const hit = all.results.find((r) => slugify(r.name) === slug || r.uid === slug);
      return hit ? fromSearchspring(hit, currency) : null;
    }
    try {
      const res = await call<RawProduct | { product?: RawProduct }>(`/products/${encodeURIComponent(slug)}`);
      const p = res && typeof res === 'object' && 'product' in res && res.product ? res.product : (res as RawProduct | null);
      return p ? fromRest(p, 0, currency) : null;
    } catch {
      return null;
    }
  }

  /** Product by the id passed to addToCart. */
  async function productById(productId: string): Promise<Product | null> {
    if (provider === 'searchspring') {
      const res = await searchspringDummySearch({ filters: { uid: [productId] }, resultsPerPage: 1 });
      return res.results[0] ? fromSearchspring(res.results[0], currency) : null;
    }
    return getProduct(productId);
  }

  return {
    info: customAdapterInfo,

    async ping() {
      if (provider === 'searchspring') return; // Dummy data: always reachable.
      try {
        await call(healthPath);
      } catch {
        await call('/products?limit=1');
      }
    },

    listCategories,
    listProducts,
    getProduct,

    async getCategory(slug) {
      return (await listCategories()).find((c) => c.slug === slug) ?? null;
    },

    /* Cart and checkout run on the built-in cart & OMS for every custom provider. */

    async getCart(cartId) {
      return carts.get(cartId) ?? null;
    },

    async createCart() {
      const cart: Cart = { id: randomUUID(), lines: [], subtotal: money(0, currency), itemCount: 0 };
      carts.set(cart.id, cart);
      return cart;
    },

    async addToCart(cartId, productId, quantity) {
      const cart = requireCart(cartId);
      const p = await productById(productId);
      if (!p) throw new Error(`Product ${productId} not found`);
      const existing = cart.lines.find((l) => l.productId === productId);
      const lines: CartLine[] = existing
        ? cart.lines.map((l) =>
            l === existing
              ? { ...l, quantity: l.quantity + quantity, total: money(l.unitPrice.amount * (l.quantity + quantity), l.unitPrice.currency) }
              : l,
          )
        : [
            ...cart.lines,
            {
              id: randomUUID(),
              productId,
              name: p.name,
              image: p.images[0],
              quantity,
              unitPrice: p.price,
              total: money(p.price.amount * quantity, p.price.currency),
            },
          ];
      const updated = recalc({ ...cart, lines }, currency);
      carts.set(cartId, updated);
      return updated;
    },

    async updateCartLine(cartId, lineId, quantity) {
      const cart = requireCart(cartId);
      const lines = cart.lines
        .map((l) => (l.id === lineId ? { ...l, quantity, total: money(l.unitPrice.amount * quantity, l.unitPrice.currency) } : l))
        .filter((l) => l.quantity > 0);
      const updated = recalc({ ...cart, lines }, currency);
      carts.set(cartId, updated);
      return updated;
    },

    async removeCartLine(cartId, lineId) {
      return this.updateCartLine(cartId, lineId, 0);
    },

    async placeOrder(cartId: string, details: CheckoutDetails): Promise<Order> {
      const cart = requireCart(cartId);
      if (cart.lines.length === 0) throw new Error('The cart is empty');
      const cur = cart.subtotal.currency;
      const shipping = cart.subtotal.amount >= SHIPPING_FREE_FROM ? 0 : SHIPPING_FEE;
      const order: Order = {
        id: randomUUID(),
        number: `CUS-${String(orders.size + 1001)}`,
        status: 'placed',
        createdAt: new Date().toISOString(),
        email: details.email,
        shippingAddress: details.shippingAddress,
        paymentMethod: details.paymentMethod,
        lines: cart.lines,
        subtotal: cart.subtotal,
        shipping: money(shipping, cur),
        total: money(cart.subtotal.amount + shipping, cur),
      };
      orders.set(order.id, order);
      carts.delete(cartId);
      return order;
    },

    async getOrder(orderId) {
      return orders.get(orderId) ?? null;
    },

    async listOrders() {
      return [...orders.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
  };
}
