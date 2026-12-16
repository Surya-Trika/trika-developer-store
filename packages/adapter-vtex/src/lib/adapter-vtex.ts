import {
  money,
  requireSettings,
  type AdapterInfo,
  type AdapterSettings,
  type Cart,
  type Category,
  type CommerceAdapter,
  type Facet,
  type Product,
  type ProductQuery,
  type SortOption,
} from '@trika/commerce-sdk';

export const vtexAdapterInfo: AdapterInfo = {
  id: 'vtex',
  label: 'VTEX',
  settings: [
    { key: 'VTEX_ACCOUNT', label: 'Account name', required: true },
    { key: 'VTEX_ENVIRONMENT', label: 'Environment', required: false },
    { key: 'VTEX_CURRENCY', label: 'Currency code', required: false },
    { key: 'VTEX_SALES_CHANNEL', label: 'Sales channel', required: false },
  ],
};

/* ---- Minimal shapes of the VTEX responses we read ---- */

interface VtexOffer { Price: number; ListPrice: number; AvailableQuantity: number }
interface VtexItem {
  itemId: string;
  images: { imageUrl: string; imageText?: string; imageLabel?: string }[];
  sellers: { sellerId: string; commertialOffer: VtexOffer }[];
}
interface VtexProduct {
  productId: string;
  productName: string;
  brand?: string;
  description?: string;
  linkText: string;
  categoriesIds?: string[];
  items: VtexItem[];
}
interface VtexFacetValue { key: string; value: string; name: string; quantity: number }
interface VtexFacet { key: string; name: string; hidden?: boolean; values: VtexFacetValue[] }
interface VtexCategoryNode { id: number; name: string; url: string; children?: VtexCategoryNode[] }
interface VtexOrderForm {
  orderFormId: string;
  value: number;
  items: {
    id: string;
    productId: string;
    name: string;
    imageUrl?: string;
    quantity: number;
    sellingPrice: number;
    price: number;
  }[];
  storePreferencesData?: { currencyCode?: string };
}

const SORTS: Record<SortOption, string> = {
  relevance: '',
  'price-asc': 'price:asc',
  'price-desc': 'price:desc',
  'name-asc': 'name:asc',
  newest: 'release:desc',
};

export function createVtexAdapter(settings: AdapterSettings): CommerceAdapter {
  requireSettings(vtexAdapterInfo, settings);
  const account = settings['VTEX_ACCOUNT'] as string;
  const environment = settings['VTEX_ENVIRONMENT'] || 'vtexcommercestable';
  const currency = settings['VTEX_CURRENCY'] || 'USD';
  const salesChannel = settings['VTEX_SALES_CHANNEL'] || '1';
  const base = `https://${account}.${environment}.com.br`;
  const search = `${base}/api/io/_v/api/intelligent-search`;

  async function call<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...init?.headers },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`VTEX ${res.status} on ${url}`);
    return (await res.json()) as T;
  }

  function mapProduct(p: VtexProduct): Product {
    const item = p.items[0];
    const offer = item?.sellers[0]?.commertialOffer;
    return {
      id: p.productId,
      slug: p.linkText,
      name: p.productName,
      brand: p.brand,
      description: p.description,
      price: money(offer?.Price ?? 0, currency),
      listPrice: offer && offer.ListPrice > offer.Price ? money(offer.ListPrice, currency) : undefined,
      images: (item?.images ?? []).map((i) => ({ url: i.imageUrl, alt: i.imageText || i.imageLabel || p.productName })),
      inStock: (offer?.AvailableQuantity ?? 0) > 0,
      categoryIds: p.categoriesIds ?? [],
      defaultVariantId: item?.itemId ?? p.productId,
    };
  }

  /**
   * Template collections ("new", "bestsellers", "sale") are not VTEX collections.
   * They map to an Intelligent Search sort instead. A numeric value is a real
   * VTEX collection (product cluster) id.
   */
  const COLLECTION_SORTS: Record<string, string> = {
    new: 'release:desc',
    newest: 'release:desc',
    bestsellers: 'orders:desc',
    sale: 'discount:desc',
  };

  /** Category slug -> its full URL path, e.g. "men-s" -> ["apparel---accessories", "men-s"]. */
  let categoryPaths: Promise<Map<string, string[]>> | undefined;
  function categoryPath(slug: string): Promise<string[]> {
    categoryPaths ??= call<VtexCategoryNode[]>(`${base}/api/catalog_system/pub/category/tree/3`)
      .then((tree) => {
        const map = new Map<string, string[]>();
        const walk = (nodes: VtexCategoryNode[]) =>
          nodes.forEach((n) => {
            const parts = new URL(n.url, base).pathname.split('/').filter(Boolean);
            const last = parts[parts.length - 1];
            if (last && !map.has(last)) map.set(last, parts);
            if (n.children?.length) walk(n.children);
          });
        walk(tree);
        return map;
      })
      .catch(() => new Map<string, string[]>());
    return categoryPaths.then((map) => map.get(slug) ?? [slug]);
  }

  /** Builds the Intelligent Search facet path, e.g. "category-1/women/category-2/dresses/brand/nora". */
  async function facetPath(q: ProductQuery): Promise<string> {
    const parts: string[] = [];
    if (q.categorySlug) (await categoryPath(q.categorySlug)).forEach((seg, i) => parts.push(`category-${i + 1}`, seg));
    if (q.collection && /^\d+$/.test(q.collection)) parts.push('productClusterIds', q.collection);
    for (const [key, values] of Object.entries(q.filters ?? {})) {
      values.forEach((v) => parts.push(key, v));
    }
    return parts.map(encodeURIComponent).join('/');
  }

  function mapCart(o: VtexOrderForm): Cart {
    const cur = o.storePreferencesData?.currencyCode || currency;
    // orderForm prices are in cents.
    return {
      id: o.orderFormId,
      lines: o.items.map((i, index) => ({
        id: String(index),
        productId: i.id,
        name: i.name,
        image: i.imageUrl ? { url: i.imageUrl, alt: i.name } : undefined,
        quantity: i.quantity,
        unitPrice: money(i.sellingPrice / 100, cur),
        total: money((i.sellingPrice * i.quantity) / 100, cur),
      })),
      subtotal: money(o.value / 100, cur),
      itemCount: o.items.reduce((n, i) => n + i.quantity, 0),
    };
  }

  async function flattenCategories(): Promise<Category[]> {
    const tree = await call<VtexCategoryNode[]>(`${base}/api/catalog_system/pub/category/tree/3`);
    const out: Category[] = [];
    const walk = (nodes: VtexCategoryNode[], parentId?: string) =>
      nodes.forEach((n) => {
        const slug = new URL(n.url, base).pathname.split('/').filter(Boolean).pop() ?? String(n.id);
        out.push({ id: String(n.id), slug, name: n.name, parentId });
        if (n.children?.length) walk(n.children, String(n.id));
      });
    walk(tree);
    return out;
  }

  const setQuantity = async (cartId: string, lineId: string, quantity: number) =>
    mapCart(
      await call<VtexOrderForm>(`${base}/api/checkout/pub/orderForm/${cartId}/items/update`, {
        method: 'POST',
        body: JSON.stringify({ orderItems: [{ index: Number(lineId), quantity }] }),
      }),
    );

  return {
    info: vtexAdapterInfo,

    async getProduct(slug) {
      const res = await call<VtexProduct[]>(`${base}/api/catalog_system/pub/products/search/${encodeURIComponent(slug)}/p`);
      return res[0] ? mapProduct(res[0]) : null;
    },

    async listProducts(q) {
      const page = q.page ?? 1;
      const pageSize = q.pageSize ?? 12;
      const params = new URLSearchParams({
        page: String(page),
        count: String(pageSize),
        locale: 'en-US',
        sc: salesChannel,
      });
      if (q.text) params.set('query', q.text);
      const collectionSort = q.collection ? COLLECTION_SORTS[q.collection.toLowerCase()] : undefined;
      const sort = (q.sort && SORTS[q.sort]) || collectionSort;
      if (sort) params.set('sort', sort);
      const path = await facetPath(q);

      const [result, facetRes] = await Promise.all([
        call<{ products: VtexProduct[]; recordsFiltered: number }>(`${search}/product_search/${path}?${params}`),
        call<{ facets: VtexFacet[] }>(`${search}/facets/${path}?${params}`).catch(() => ({ facets: [] })),
      ]);

      const facets: Facet[] = facetRes.facets
        .filter((f) => !f.hidden)
        .map((f) => ({
          key: f.key,
          label: f.name,
          values: f.values.map((v) => ({ value: v.value, label: v.name, count: v.quantity })),
        }));

      return { items: result.products.map(mapProduct), total: result.recordsFiltered, page, pageSize, facets };
    },

    listCategories: flattenCategories,

    async getCategory(slug) {
      return (await flattenCategories()).find((c) => c.slug === slug) ?? null;
    },

    async getCart(cartId) {
      try {
        return mapCart(await call<VtexOrderForm>(`${base}/api/checkout/pub/orderForm/${cartId}?sc=${salesChannel}`));
      } catch {
        return null;
      }
    },

    async createCart() {
      return mapCart(
        await call<VtexOrderForm>(`${base}/api/checkout/pub/orderForm?forceNewCart=true&sc=${salesChannel}`, { method: 'POST', body: '{}' }),
      );
    },

    async addToCart(cartId, skuId, quantity) {
      return mapCart(
        await call<VtexOrderForm>(`${base}/api/checkout/pub/orderForm/${cartId}/items?sc=${salesChannel}`, {
          method: 'POST',
          body: JSON.stringify({ orderItems: [{ id: skuId, quantity, seller: '1' }] }),
        }),
      );
    },

    updateCartLine: setQuantity,

    removeCartLine: (cartId, lineId) => setQuantity(cartId, lineId, 0),

    /** VTEX runs its own checkout; the shopper continues there with this orderForm. */
    async ping() {
      await call(`${base}/api/catalog_system/pub/category/tree/1`);
    },

    hostedCheckoutUrl: (cartId) => `${base}/checkout/?orderFormId=${encodeURIComponent(cartId)}#/cart`,
  };
}
