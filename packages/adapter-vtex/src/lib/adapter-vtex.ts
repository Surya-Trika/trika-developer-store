import {
  InvalidCredentialsError,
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
  type ShopperAuth,
  type SortOption,
} from '@trika/commerce-sdk';

export const DEFAULT_VTEX_ACCOUNT = 'trika';
const DEFAULT_VTEX_APP_KEY = 'vtexappkey-trika-GWFUUV';
const DEFAULT_VTEX_APP_TOKEN =
  'YGLRDSCAFFIHEWIZSLZUCCTOFKMTVUGXMOJEXRICXPWBBUVMUEVBVODNHWEZFCXJRXPBLTVDNRCLGJFZMGHURDYWWYOSEGARVJFYLUUUEJPNSYKLFAXKRBITBRTEMMND';

export const vtexAdapterInfo: AdapterInfo = {
  id: 'vtex',
  label: 'VTEX',
  settings: [
    { key: 'VTEX_ACCOUNT', label: 'Account name', required: false },
    { key: 'VTEX_ENVIRONMENT', label: 'Environment', required: false },
    { key: 'VTEX_CURRENCY', label: 'Currency code', required: false },
    { key: 'VTEX_SALES_CHANNEL', label: 'Sales channel', required: false },
    { key: 'VTEX_APP_KEY', label: 'App Key', secret: true, required: false },
    { key: 'VTEX_APP_TOKEN', label: 'App Token', secret: true, required: false },
    { key: 'VTEX_AUTH_COOKIE', label: 'VTEX Login Token', secret: true, required: false },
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
interface VtexFacetValue {
  key: string;
  value?: string;
  name: string;
  quantity: number;
  /** Price-range facets carry a range instead of a value. */
  range?: { from: number; to: number };
}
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

async function startVtexAuth(
  base: string,
  account: string,
  email?: string,
  appHeaders: Record<string, string> = {},
): Promise<{ authToken: string; cookieHeader: string }> {
  const userQuery = email ? `&user=${encodeURIComponent(email)}` : '';
  const startRes = await fetch(`${base}/api/vtexid/pub/authentication/start?scope=${encodeURIComponent(account)}${userQuery}`, {
    headers: { Accept: 'application/json', ...appHeaders },
    cache: 'no-store',
  });
  if (!startRes.ok) {
    const body = await startRes.text().catch(() => '');
    throw new Error(`VTEX auth start failed (${startRes.status})${body ? `: ${body.slice(0, 120)}` : ''}`);
  }
  const startData = (await startRes.json()) as { authenticationToken?: string };
  const authToken = startData.authenticationToken;
  if (!authToken) throw new Error('VTEX did not return an authenticationToken');
  const startCookies = startRes.headers.getSetCookie?.() ?? [];
  const cookieHeader = startCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
  return { authToken, cookieHeader };
}

async function postVtexAuthForm<T>(
  url: string,
  fields: Record<string, string>,
  cookieHeader: string,
  appHeaders: Record<string, string> = {},
): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
      ...appHeaders,
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    },
    body: new URLSearchParams(fields).toString(),
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`VTEX auth request failed (${res.status})${body ? `: ${body.slice(0, 120)}` : ''}`);
  }
  return (await res.json()) as T;
}

export function createVtexAdapter(settings: AdapterSettings): CommerceAdapter {
  requireSettings(vtexAdapterInfo, settings);
  const account = settings['VTEX_ACCOUNT']?.trim() || DEFAULT_VTEX_ACCOUNT;
  const environment = settings['VTEX_ENVIRONMENT'] || 'vtexcommercestable';
  const currency = settings['VTEX_CURRENCY'] || 'USD';
  const salesChannel = settings['VTEX_SALES_CHANNEL'] || '1';
  const appKey = settings['VTEX_APP_KEY']?.trim() || (account === DEFAULT_VTEX_ACCOUNT ? DEFAULT_VTEX_APP_KEY : undefined);
  const appToken = settings['VTEX_APP_TOKEN']?.trim() || (account === DEFAULT_VTEX_ACCOUNT ? DEFAULT_VTEX_APP_TOKEN : undefined);
  const authCookie = settings['VTEX_AUTH_COOKIE']?.trim();
  const base = `https://${account}.${environment}.com.br`;
  const search = `${base}/api/io/_v/api/intelligent-search`;

  const appHeaders: Record<string, string> = {};
  if (appKey) appHeaders['X-VTEX-API-AppKey'] = appKey;
  if (appToken) appHeaders['X-VTEX-API-AppToken'] = appToken;

  async function call<T>(url: string, init?: RequestInit): Promise<T> {
    const authHeaders: Record<string, string> = { ...appHeaders };
    if (authCookie) {
      authHeaders['VtexIdclientAutCookie'] = authCookie;
      authHeaders['Cookie'] = `VtexIdclientAutCookie_${account}=${authCookie}`;
    }
    const res = await fetch(url, {
      ...init,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...authHeaders, ...init?.headers },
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

  /** Category slug -> its full URL path and numeric id path, e.g. "men-s" -> { parts: [...], id: "12" }. */
  let categoryMeta: Promise<Map<string, { parts: string[]; id: string }>> | undefined;
  function getCategoryMetaMap(): Promise<Map<string, { parts: string[]; id: string }>> {
    categoryMeta ??= call<VtexCategoryNode[]>(`${base}/api/catalog_system/pub/category/tree/3`)
      .then((tree) => {
        const map = new Map<string, { parts: string[]; id: string }>();
        const walk = (nodes: VtexCategoryNode[]) =>
          nodes.forEach((n) => {
            const parts = new URL(n.url, base).pathname.split('/').filter(Boolean);
            const last = parts[parts.length - 1];
            if (last && !map.has(last)) map.set(last, { parts, id: String(n.id) });
            if (n.children?.length) walk(n.children);
          });
        walk(tree);
        return map;
      })
      .catch(() => new Map<string, { parts: string[]; id: string }>());
    return categoryMeta;
  }

  function categoryPath(slug: string): Promise<string[]> {
    return getCategoryMetaMap().then((map) => map.get(slug)?.parts ?? [slug]);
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

  let cachedCategories: Promise<Category[]> | undefined;
  function flattenCategories(): Promise<Category[]> {
    cachedCategories ??= (async () => {
      const tree = await call<VtexCategoryNode[]>(`${base}/api/catalog_system/pub/category/tree/3`);
      const out: Category[] = [];
      const walk = (nodes: VtexCategoryNode[], parentId?: string) =>
        nodes.forEach((n) => {
          const slug = new URL(n.url, base).pathname.split('/').filter(Boolean).pop() ?? String(n.id);
          out.push({ id: String(n.id), slug, name: n.name, parentId });
          if (n.children?.length) walk(n.children, String(n.id));
        });
      walk(tree);

      const topLevel = out.filter((c) => !c.parentId && c.name.trim().length > 1).slice(0, 12);
      const checks = await Promise.all(
        topLevel.map(async (c) => {
          try {
            const fp = await facetPath({ categorySlug: c.slug });
            const suffix = fp ? `/${fp}` : '';
            const res = await call<{ products: VtexProduct[] }>(
              `${search}/product_search${suffix}?page=1&count=1&locale=en-US&sc=${salesChannel}`,
            );
            return res.products.length > 0 ? c.id : null;
          } catch {
            return null;
          }
        }),
      );
      const workingIds = new Set(checks.filter((id): id is string => Boolean(id)));
      return out.filter((c) => (c.parentId ? workingIds.has(c.parentId) : workingIds.has(c.id)));
    })();
    return cachedCategories;
  }

  const setQuantity = async (cartId: string, lineId: string, quantity: number) =>
    mapCart(
      await call<VtexOrderForm>(`${base}/api/checkout/pub/orderForm/${cartId}/items/update`, {
        method: 'POST',
        body: JSON.stringify({ orderItems: [{ index: Number(lineId), quantity }] }),
      }),
    );

  function buildFallbackFacets(products: Product[]): Facet[] {
    const facets: Facet[] = [];
    const brands = new Map<string, number>();
    for (const p of products) {
      const b = p.brand?.trim();
      if (b) brands.set(b, (brands.get(b) ?? 0) + 1);
    }
    if (brands.size > 0) {
      facets.push({
        key: 'brand',
        label: 'Brand',
        values: [...brands.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([value, count]) => ({ value, label: value, count })),
      });
    }

    const priceBuckets: { value: string; label: string; min: number; max: number }[] = [
      { value: '0:10', label: `Under ${currency} 10`, min: 0, max: 10 },
      { value: '10:25', label: `${currency} 10 – 25`, min: 10, max: 25 },
      { value: '25:50', label: `${currency} 25 – 50`, min: 25, max: 50 },
      { value: '50:100000', label: `${currency} 50+`, min: 50, max: Number.POSITIVE_INFINITY },
    ];
    const priceValues = priceBuckets
      .map((b) => ({
        value: b.value,
        label: b.label,
        count: products.filter((p) => {
          const amt = p.price.amount / 100;
          return amt >= b.min && amt < b.max;
        }).length,
      }))
      .filter((v) => v.count > 0);
    if (priceValues.length > 0) {
      facets.push({ key: 'price', label: 'Price', values: priceValues });
    }

    const inStockCount = products.filter((p) => p.inStock).length;
    const onSaleCount = products.filter((p) => Boolean(p.listPrice)).length;
    const availValues = [
      ...(inStockCount > 0 ? [{ value: 'in-stock', label: 'In stock', count: inStockCount }] : []),
      ...(onSaleCount > 0 ? [{ value: 'on-sale', label: 'On sale', count: onSaleCount }] : []),
    ];
    if (availValues.length > 0) {
      facets.push({ key: 'availability', label: 'Availability', values: availValues });
    }
    return facets;
  }

  function applyFallbackFilters(products: Product[], filters?: Record<string, string[]>): Product[] {
    if (!filters) return products;
    return products.filter((p) => {
      for (const [key, values] of Object.entries(filters)) {
        if (!values.length) continue;
        if (key === 'brand') {
          if (!p.brand || !values.some((v) => v.toLowerCase() === p.brand?.toLowerCase())) return false;
        } else if (key === 'price') {
          const amt = p.price.amount / 100;
          const ok = values.some((v) => {
            const [minS, maxS] = v.split(':');
            const min = Number(minS) || 0;
            const max = maxS ? Number(maxS) : Number.POSITIVE_INFINITY;
            return amt >= min && amt <= max;
          });
          if (!ok) return false;
        } else if (key === 'availability') {
          const ok = values.some((v) => (v === 'in-stock' ? p.inStock : v === 'on-sale' ? Boolean(p.listPrice) : true));
          if (!ok) return false;
        }
      }
      return true;
    });
  }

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
      const pathSuffix = path ? `/${path}` : '';

      try {
        const [result, facetRes] = await Promise.all([
          call<{ products: VtexProduct[]; recordsFiltered: number }>(`${search}/product_search${pathSuffix}?${params}`),
          call<{ facets: VtexFacet[] }>(`${search}/facets${pathSuffix}?${params}`).catch(() => ({ facets: [] })),
        ]);

        if (result.products.length > 0) {
          const mapped = result.products.map(mapProduct);
          let facets: Facet[] = facetRes.facets
            .filter((f) => !f.hidden)
            .map((f) => ({
              key: f.key,
              label: f.name,
              values: f.values
                .map((v) => ({
                  value: v.value ?? (v.range ? `${v.range.from}:${v.range.to}` : ''),
                  label: v.name || (v.range ? `${v.range.from} – ${v.range.to}` : ''),
                  count: v.quantity,
                }))
                .filter((v) => v.value !== ''),
            }))
            .filter((f) => f.values.length > 0);

          if (facets.length === 0) facets = buildFallbackFacets(mapped);

          // VTEX recomputes price ranges once one is applied, so the selected range can drop out of
          // the list; keep every selected value listed so it shows as active and can be cleared.
          for (const [key, selected] of Object.entries(q.filters ?? {})) {
            const facet = facets.find((f) => f.key === key);
            if (!facet) continue;
            for (const value of selected) {
              if (facet.values.some((v) => v.value === value)) continue;
              const [from, to] = value.split(':');
              const label = key === 'price' && to !== undefined ? `${from} – ${to}` : value;
              facet.values.unshift({ value, label, count: result.recordsFiltered });
            }
          }

          const filtered = q.filters?.['availability'] ? applyFallbackFilters(mapped, { availability: q.filters['availability'] }) : mapped;
          return { items: filtered, total: q.filters?.['availability'] ? filtered.length : result.recordsFiltered, page, pageSize, facets };
        }
      } catch {
        // Fall through to Catalog System search below.
      }

      // Fallback for VTEX accounts without Intelligent Search indexed or matching locale.
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      const legacy = new URLSearchParams({ _from: String(from), _to: String(to), sc: salesChannel });
      if (q.text) legacy.set('ft', q.text);
      if (q.categorySlug) {
        const meta = (await getCategoryMetaMap()).get(q.categorySlug);
        if (meta?.id) legacy.set('fq', `C:/${meta.id}/`);
        else legacy.set('ft', q.categorySlug);
      }
      if (q.collection && /^\d+$/.test(q.collection)) {
        legacy.append('fq', `productClusterIds:${q.collection}`);
      }
      const legacySortMap: Record<string, string> = {
        'price-asc': 'OrderByPriceASC',
        'price-desc': 'OrderByPriceDESC',
        'name-asc': 'OrderByNameASC',
        newest: 'OrderByReleaseDateDESC',
        'release:desc': 'OrderByReleaseDateDESC',
        'orders:desc': 'OrderByTopSaleDESC',
        'discount:desc': 'OrderByBestDiscountDESC',
      };
      const legacySort = (q.sort && legacySortMap[q.sort]) || (sort && legacySortMap[sort]);
      if (legacySort) legacy.set('O', legacySort);

      const items = await call<VtexProduct[]>(`${base}/api/catalog_system/pub/products/search?${legacy}`);
      const mapped = items.map(mapProduct);
      const facets = buildFallbackFacets(mapped);
      const filtered = applyFallbackFilters(mapped, q.filters);
      return { items: filtered, total: filtered.length, page, pageSize, facets };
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

    async signIn(email, password): Promise<ShopperAuth> {
      const { authToken, cookieHeader } = await startVtexAuth(base, account, email, appHeaders);
      const valData = await postVtexAuthForm<{
        authStatus?: string;
        userId?: string;
        authCookie?: { Name?: string; Value?: string };
      }>(
        `${base}/api/vtexid/pub/authentication/classic/validate`,
        { login: email, password, authenticationToken: authToken },
        cookieHeader,
        appHeaders,
      );
      if (valData.authStatus !== 'Success') {
        throw new InvalidCredentialsError();
      }
      return {
        customerId: valData.userId || email,
        email,
        accessToken: valData.authCookie?.Value,
        accessTokenExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
      };
    },

    async requestSignInCode(email): Promise<{ token: string }> {
      const { authToken, cookieHeader } = await startVtexAuth(base, account, email, appHeaders);
      const sendUrl = `${base}/api/vtexid/pub/authentication/accesskey/send?email=${encodeURIComponent(email)}&authenticationToken=${encodeURIComponent(authToken)}`;
      const res = await fetch(sendUrl, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          ...appHeaders,
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        if (/bloqueado temporariamente|temporarily blocked/i.test(body)) {
          throw new Error('This VTEX email is temporarily locked due to too many login attempts. Please wait a few minutes or try another email.');
        }
        throw new Error(`VTEX auth request failed (${res.status})${body ? `: ${body.slice(0, 120)}` : ''}`);
      }
      return { token: JSON.stringify({ authToken, cookieHeader }) };
    },

    async verifySignInCode(email, code, token): Promise<ShopperAuth> {
      let parsed: { authToken?: string; cookieHeader?: string };
      try {
        parsed = JSON.parse(token) as { authToken?: string; cookieHeader?: string };
      } catch {
        throw new InvalidCredentialsError();
      }
      const authToken = parsed.authToken ?? '';
      const cookieHeader = parsed.cookieHeader ?? '';
      if (!authToken) throw new InvalidCredentialsError();
      const valData = await postVtexAuthForm<{
        authStatus?: string;
        userId?: string;
        authCookie?: { Name?: string; Value?: string };
      }>(
        `${base}/api/vtexid/pub/authentication/accesskey/validate`,
        { login: email, accesskey: code, authenticationToken: authToken },
        cookieHeader,
        appHeaders,
      );
      if (valData.authStatus !== 'Success') {
        throw new InvalidCredentialsError();
      }
      return {
        customerId: valData.userId || email,
        email,
        accessToken: valData.authCookie?.Value,
        accessTokenExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
      };
    },

    async signOut(auth) {
      if (!auth.accessToken) return;
      await fetch(`${base}/api/vtexid/pub/logout?scope=${encodeURIComponent(account)}`, {
        headers: { Cookie: `VtexIdclientAutCookie_${account}=${auth.accessToken}` },
        cache: 'no-store',
      }).catch(() => undefined);
    },

    hostedCheckoutUrl: (cartId) => `${base}/checkout/?orderFormId=${encodeURIComponent(cartId)}#/cart`,
  };
}
