import {
  money,
  AccountExistsError,
  decodeEntities,
  InvalidCredentialsError,
  type ShopperAuth,
  requireSettings,
  type AdapterInfo,
  type AdapterSettings,
  type Cart,
  type Category,
  type CommerceAdapter,
  type Product,
  type ProductQuery,
  type SortOption,
} from '@trika/commerce-sdk';

export const kiboAdapterInfo: AdapterInfo = {
  id: 'kibo',
  label: 'Kibo Commerce',
  settings: [
    { key: 'KIBO_API_HOST', label: 'API host', required: true },
    { key: 'KIBO_AUTH_HOST', label: 'Auth host', required: true },
    { key: 'KIBO_CLIENT_ID', label: 'Client ID', required: true },
    { key: 'KIBO_SHARED_SECRET', label: 'Shared secret', secret: true, required: true },
    { key: 'KIBO_CURRENCY', label: 'Currency code', required: false },
  ],
};

/* ---- Minimal shapes of the Kibo responses we read ---- */

interface KiboProduct {
  productCode: string;
  content?: {
    productName?: string;
    productFullDescription?: string;
    productImages?: { imageUrl?: string; altText?: string }[];
  };
  price?: { price?: number; salePrice?: number };
  inventoryInfo?: { manageStock?: boolean; onlineStockAvailable?: number };
  categories?: { categoryId?: number }[];
  properties?: { attributeFQN?: string; values?: { stringValue?: string; value?: unknown }[] }[];
}
interface KiboFacet {
  field: string;
  label: string;
  values: { label: string; value: string; count: number; filterValue?: string }[];
}
interface KiboCategory {
  categoryId: number;
  categoryCode?: string;
  content?: { name?: string; slug?: string };
  childrenCategories?: KiboCategory[];
}
interface KiboCart {
  id: string;
  subtotal?: number;
  currencyCode?: string;
  items?: {
    id: string;
    quantity: number;
    subtotal?: number;
    product: { productCode: string; name?: string; imageUrl?: string; price?: { price?: number; salePrice?: number } };
  }[];
}

const SORTS: Record<SortOption, string> = {
  relevance: '',
  'price-asc': 'price asc',
  'price-desc': 'price desc',
  'name-asc': 'productName asc',
  newest: 'createDate desc',
};

/**
 * Template collections on tenants without a tenant~collection property. Kibo search
 * has no sales-rank or on-sale field, so the others keep Kibo's default (relevance) order.
 */
const COLLECTION_SORTS: Record<string, string> = {
  new: 'createDate desc',
  newest: 'createDate desc',
};

const PRODUCT_FIELDS = `
  productCode
  content { productName productFullDescription productImages { imageUrl altText } }
  price { price salePrice }
  inventoryInfo { manageStock onlineStockAvailable }
  categories { categoryId }
  properties { attributeFQN values { stringValue value } }
`;

const CATEGORY_FIELDS = `categoryId categoryCode content { name slug }`;

/** Kibo often returns protocol-relative image URLs ("//cdn..."). */
const absolute = (url = '') => (url.startsWith('//') ? `https:${url}` : url);

export function createKiboAdapter(settings: AdapterSettings): CommerceAdapter {
  requireSettings(kiboAdapterInfo, settings);
  // Accept pasted URLs ("https://t123.sandbox.mozu.com/") as well as bare host names.
  const hostOf = (value: string) => value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const apiHost = hostOf(settings['KIBO_API_HOST'] as string);
  const authHost = hostOf(settings['KIBO_AUTH_HOST'] as string);
  const currency = settings['KIBO_CURRENCY'] || 'USD';

  let token: { value: string; expiresAt: number } | null = null;
  /** Whether this tenant defines the tenant~collection product property; unknown until the first collection query. */
  let collectionProperty: boolean | undefined;

  /** App-level OAuth token (client credentials), cached until shortly before expiry. */
  async function getToken(): Promise<string> {
    if (token && token.expiresAt > Date.now() + 60_000) return token.value;
    const res = await fetch(`https://${authHost}/api/platform/applications/authtickets/oauth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: settings['KIBO_CLIENT_ID'],
        client_secret: settings['KIBO_SHARED_SECRET'],
        grant_type: 'client_credentials',
      }),
      cache: 'no-store',
    });
    if (!res.ok) {
      // Kibo explains the failure in the body ("INVALID_CREDENTIALS", "Item not found: Tenant", ...).
      const detail = await res
        .json()
        .then((b: { errorCode?: string; message?: string; items?: { errorCode?: string; message?: string }[] }) => {
          const e = b.message ? b : b.items?.[0];
          return e?.message ? ` (${[e.errorCode, e.message].filter(Boolean).join(': ')})` : '';
        })
        .catch(() => '');
      const hint =
        res.status === 401 ? '. Check the client ID (namespace.app.version.Release) and shared secret, and that the auth host is the one for that app' : '';
      throw new Error(`Kibo auth at ${authHost} failed with ${res.status}${detail}${hint}`);
    }
    const body = (await res.json()) as { access_token: string; expires_in: number };
    token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return token.value;
  }

  async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const res = await fetch(`https://${apiHost}/graphql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}` },
      body: JSON.stringify({ query, variables }),
      cache: 'no-store',
    });
    const raw = await res.text();
    let body: { data?: T; errors?: { message: string }[] } = {};
    if (raw.trim()) {
      try {
        body = JSON.parse(raw) as { data?: T; errors?: { message: string }[] };
      } catch {
        throw new Error(`Kibo GraphQL error: HTTP ${res.status} (${raw.trim().slice(0, 140)})`);
      }
    }
    if (!res.ok || body.errors?.length || !body.data) {
      const detail = body.errors?.map((e) => e.message).join('; ') || `HTTP ${res.status} (empty response)`;
      throw new Error(`Kibo GraphQL error: ${detail}`);
    }
    return body.data;
  }

  async function rest<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`https://${apiHost}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}`, ...init?.headers },
      cache: 'no-store',
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`Kibo ${res.status} on ${path}${raw.trim() ? `: ${raw.trim().slice(0, 140)}` : ''}`);
    if (res.status === 204 || !raw.trim()) return null as T;
    return JSON.parse(raw) as T;
  }

  /* ---- Shopper accounts: Kibo customer auth tickets ---- */

  interface KiboAuthTicket {
    accessToken: string;
    accessTokenExpiration?: string;
    refreshToken: string;
    refreshTokenExpiration?: string;
    customerAccount: { id: number; emailAddress?: string; userName?: string; firstName?: string; lastName?: string };
  }

  const toAuth = (t: KiboAuthTicket): ShopperAuth => ({
    customerId: String(t.customerAccount.id),
    email: t.customerAccount.emailAddress ?? t.customerAccount.userName ?? '',
    firstName: t.customerAccount.firstName || undefined,
    lastName: t.customerAccount.lastName || undefined,
    accessToken: t.accessToken,
    accessTokenExpiresAt: t.accessTokenExpiration ? Date.parse(t.accessTokenExpiration) : undefined,
    refreshToken: t.refreshToken,
    refreshTokenExpiresAt: t.refreshTokenExpiration ? Date.parse(t.refreshTokenExpiration) : undefined,
  });

  /** Like rest(), but hands back the status and Kibo's errorCode so auth failures can be told apart. */
  async function customerCall<T>(path: string, init: RequestInit): Promise<{ ok: true; body: T } | { ok: false; status: number; code: string }> {
    const res = await fetch(`https://${apiHost}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getToken()}`, ...init.headers },
      cache: 'no-store',
    });
    if (res.ok) return { ok: true, body: (res.status === 204 ? null : await res.json()) as T };
    const err = (await res.json().catch(() => ({}))) as { errorCode?: string; message?: string };
    return { ok: false, status: res.status, code: `${err.errorCode ?? ''} ${err.message ?? ''}`.trim() };
  }

  function mapProduct(p: KiboProduct): Product {
    const price = p.price?.salePrice ?? p.price?.price ?? 0;
    const list = p.price?.price;
    const brand = p.properties
      ?.find((x) => x.attributeFQN?.toLowerCase().endsWith('~brand'))
      ?.values?.[0]?.stringValue;
    // Kibo stores names HTML-encoded (e.g. 1&quot;); descriptions stay HTML, everything shown as text is decoded.
    const name = decodeEntities(p.content?.productName) ?? p.productCode;
    const stock = p.inventoryInfo;
    return {
      id: p.productCode,
      slug: p.productCode,
      name,
      brand: decodeEntities(brand),
      description: p.content?.productFullDescription,
      price: money(price, currency),
      listPrice: list && list > price ? money(list, currency) : undefined,
      images: (p.content?.productImages ?? []).map((i) => ({
        url: absolute(i.imageUrl),
        alt: decodeEntities(i.altText) || name,
      })),
      inStock: !stock?.manageStock || (stock.onlineStockAvailable ?? 0) > 0,
      categoryIds: (p.categories ?? []).map((c) => String(c.categoryId)),
      defaultVariantId: p.productCode,
    };
  }

  async function flattenCategories(): Promise<Category[]> {
    const data = await gql<{ categoriesTree: { items: KiboCategory[] } }>(`
      query { categoriesTree { items { ${CATEGORY_FIELDS}
        childrenCategories { ${CATEGORY_FIELDS} childrenCategories { ${CATEGORY_FIELDS} } } } } }`);
    const out: Category[] = [];
    const walk = (nodes: KiboCategory[] = [], parentId?: string) =>
      nodes.forEach((c) => {
        out.push({
          id: String(c.categoryId),
          slug: c.categoryCode || c.content?.slug || String(c.categoryId),
          name: decodeEntities(c.content?.name) ?? String(c.categoryId),
          parentId,
        });
        walk(c.childrenCategories, String(c.categoryId));
      });
    walk(data.categoriesTree.items);
    return out;
  }

  function mapCart(c: KiboCart): Cart {
    const cur = c.currencyCode || currency;
    const items = c.items ?? [];
    return {
      id: c.id,
      lines: items.map((i) => {
        const unit = i.product.price?.salePrice ?? i.product.price?.price ?? 0;
        return {
          id: i.id,
          productId: i.product.productCode,
          name: decodeEntities(i.product.name) ?? i.product.productCode,
          image: i.product.imageUrl ? { url: absolute(i.product.imageUrl), alt: decodeEntities(i.product.name) ?? '' } : undefined,
          quantity: i.quantity,
          unitPrice: money(unit, cur),
          total: money(i.subtotal ?? unit * i.quantity, cur),
        };
      }),
      subtotal: money(c.subtotal ?? 0, cur),
      itemCount: items.reduce((n, i) => n + i.quantity, 0),
    };
  }

  return {
    info: kiboAdapterInfo,

    async getProduct(slug) {
      try {
        const data = await gql<{ product: KiboProduct | null }>(
          `query ($code: String!) { product(productCode: $code) { ${PRODUCT_FIELDS} } }`,
          { code: slug },
        );
        return data.product ? mapProduct(data.product) : null;
      } catch (error) {
        // Not found is an answer (the page shows "Product not found"); anything else (auth, network) is a fault to see in the logs.
        if (!/not found/i.test((error as Error).message)) console.error(`Kibo getProduct(${slug}) failed`, error);
        return null;
      }
    },

    async listProducts(q: ProductQuery) {
      const page = q.page ?? 1;
      const pageSize = q.pageSize ?? 12;
      const filters: string[] = [];
      if (q.categorySlug) {
        const cat = (await flattenCategories()).find((c) => c.slug === q.categorySlug);
        if (!cat) return { items: [], total: 0, page, pageSize, facets: [] };
        filters.push(`categoryId req ${cat.id}`);
      }
      // A collection is a Kibo product property (tenant~collection eq new) on tenants that define one.
      // Elsewhere Kibo rejects that filter, so template collections ("new", "bestsellers") become a sort instead.
      const collection = q.collection?.toLowerCase();
      const useProperty = Boolean(collection) && collectionProperty !== false && /^[\w-]+$/.test(collection ?? '');
      if (useProperty) filters.push(`properties.tenant~collection eq ${collection}`);
      const collectionSort = collection && !useProperty ? COLLECTION_SORTS[collection] : undefined;

      const facetValueFilter = Object.entries(q.filters ?? {})
        .flatMap(([key, values]) => values.map((v) => `${key}:${v}`))
        .join(',');

      const search = (filter: string[], collectionSortBy: string | undefined) => gql<{
        productSearch: { totalCount: number; items: KiboProduct[]; facets?: KiboFacet[] };
      }>(
        `query ($query: String, $filter: String, $startIndex: Int, $pageSize: Int, $sortBy: String, $facetValueFilter: String) {
          productSearch(query: $query, filter: $filter, startIndex: $startIndex, pageSize: $pageSize, sortBy: $sortBy,
            facetValueFilter: $facetValueFilter, facetTemplate: "categoryId:1") {
            totalCount
            items { ${PRODUCT_FIELDS} }
            facets { field label values { label value count filterValue } }
          }
        }`,
        {
          query: q.text,
          filter: filter.join(' and ') || undefined,
          startIndex: (page - 1) * pageSize,
          pageSize,
          sortBy: (q.sort && SORTS[q.sort]) || collectionSortBy || undefined,
          facetValueFilter: facetValueFilter || undefined,
        },
      );

      let data;
      try {
        data = await search(filters, collectionSort);
        if (useProperty) collectionProperty = true;
      } catch (error) {
        // "... is an unknown search field": this tenant has no collection property. Remember that and sort instead.
        if (!useProperty || !/unknown search field|unable to find field/i.test((error as Error).message)) throw error;
        collectionProperty = false;
        data = await search(filters.slice(0, -1), COLLECTION_SORTS[collection ?? '']);
      }

      const r = data.productSearch;
      return {
        items: r.items.map(mapProduct),
        total: r.totalCount,
        page,
        pageSize,
        facets: (r.facets ?? []).map((f) => ({
          key: f.field,
          label: decodeEntities(f.label),
          values: f.values.map((v) => ({ value: v.value, label: decodeEntities(v.label), count: v.count })),
        })),
      };
    },

    listCategories: flattenCategories,

    async getCategory(slug) {
      return (await flattenCategories()).find((c) => c.slug === slug) ?? null;
    },

    async getCart(cartId) {
      try {
        // Kibo answers an unknown cart id with 200 and a null body.
        const cart = await rest<KiboCart | null>(`/api/commerce/carts/${encodeURIComponent(cartId)}`);
        return cart?.id ? mapCart(cart) : null;
      } catch {
        return null;
      }
    },

    async createCart(shopper) {
      // Kibo carts belong to a shopper: the signed-in customer, else a fresh anonymous shopper.
      // Only creating the cart needs the shopper's token (x-vol-user-claims); every later
      // cart call works by cart id with the app token, so the token is not kept.
      const customerToken =
        shopper?.accessToken && (shopper.accessTokenExpiresAt ?? Infinity) > Date.now() + 60_000 ? shopper.accessToken : undefined;
      const claims =
        customerToken ?? (await rest<{ accessToken: string }>('/api/commerce/customer/authtickets/anonymousshopper')).accessToken;
      // PUT on the current cart saves it (GET only returns an unsaved cart without an id).
      const cart = await rest<KiboCart>('/api/commerce/carts/current', {
        method: 'PUT',
        headers: { 'x-vol-user-claims': claims },
        body: '{}',
      });
      if (!cart?.id) throw new Error('Kibo did not return a cart id');
      return mapCart(cart);
    },

    async addToCart(cartId, productCode, quantity) {
      await rest(`/api/commerce/carts/${cartId}/items`, {
        method: 'POST',
        body: JSON.stringify({ product: { productCode }, quantity, fulfillmentMethod: 'Ship' }),
      });
      return mapCart(await rest<KiboCart>(`/api/commerce/carts/${cartId}`));
    },

    async updateCartLine(cartId, lineId, quantity) {
      if (quantity <= 0) return this.removeCartLine(cartId, lineId);
      await rest(`/api/commerce/carts/${cartId}/items/${lineId}/${quantity}`, { method: 'PUT' });
      return mapCart(await rest<KiboCart>(`/api/commerce/carts/${cartId}`));
    },

    async signIn(email, password) {
      const res = await customerCall<KiboAuthTicket>('/api/commerce/customer/authtickets', {
        method: 'POST',
        body: JSON.stringify({ username: email, password }),
      });
      if (res.ok) return toAuth(res.body);
      if ([400, 401, 403, 404].includes(res.status)) throw new InvalidCredentialsError();
      throw new Error(`Kibo sign-in failed (${res.status}${res.code ? `: ${res.code}` : ''})`);
    },

    async register({ email, password, firstName, lastName }) {
      const res = await customerCall<KiboAuthTicket>('/api/commerce/customer/accounts/Add-Account-And-Login', {
        method: 'POST',
        body: JSON.stringify({
          account: { emailAddress: email, userName: email, firstName, lastName, acceptsMarketing: false, isAnonymous: false },
          password,
          isImport: false,
        }),
      });
      if (res.ok) return toAuth(res.body);
      if (res.status === 409 || /exist|duplicate/i.test(res.code)) throw new AccountExistsError();
      // Kibo's own message explains password rules and similar problems.
      throw new Error(`Kibo could not create the account${res.code ? `: ${res.code.slice(0, 160)}` : ` (${res.status})`}`);
    },

    async signOut(auth) {
      if (!auth.refreshToken) return;
      await customerCall<null>(`/api/commerce/customer/authtickets?refreshToken=${encodeURIComponent(auth.refreshToken)}`, { method: 'DELETE' });
    },

    /** Stores and dealers set up for in-store pickup (location usage type "SP"). */
    async listLocations() {
      interface KiboLocation {
        code: string;
        name?: string;
        phone?: string;
        address?: { address1?: string; cityOrTown?: string; stateOrProvince?: string; postalOrZipCode?: string };
        geo?: { lat?: number; lng?: number };
      }
      const res = await rest<{ items?: KiboLocation[] }>('/api/commerce/storefront/locationUsageTypes/SP/locations?pageSize=200');
      return (res.items ?? []).map((l) => ({
        id: l.code,
        name: decodeEntities(l.name) ?? l.code,
        address: [l.address?.address1, l.address?.cityOrTown, [l.address?.stateOrProvince, l.address?.postalOrZipCode].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(', '),
        phone: l.phone,
        lat: l.geo?.lat,
        lng: l.geo?.lng,
      }));
    },

    async ping() {
      // Checks both the OAuth credentials and the API host.
      try {
        await gql<{ categoriesTree: { items: unknown[] } }>('query { categoriesTree { items { categoryId } } }');
      } catch (gqlErr) {
        try {
          await rest('/api/commerce/catalog/storefront/products?pageSize=1');
        } catch {
          const msg = (gqlErr as Error).message;
          const hint = /target of an invocation|empty response/i.test(msg)
            ? ' — Ensure KIBO_API_HOST includes your site ID (e.g. t12345-s67890.sandbox.mozu.com) and your app has Storefront Read permissions.'
            : '';
          throw new Error(`${msg}${hint}`, { cause: gqlErr });
        }
      }
    },

    async removeCartLine(cartId, lineId) {
      await rest(`/api/commerce/carts/${cartId}/items/${lineId}`, { method: 'DELETE' });
      return mapCart(await rest<KiboCart>(`/api/commerce/carts/${cartId}`));
    },
  };
}
