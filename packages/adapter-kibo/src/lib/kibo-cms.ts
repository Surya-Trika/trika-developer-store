import {
  requireSettings,
  type AdapterInfo,
  type AdapterSettings,
  type CategoryBanner,
  type ContentLink,
  type ContentSource,
  type FooterContent,
  type MapSettings,
  type MegaMenuPromo,
  type StoreLabels,
  type PromoBarContent,
} from '@trika/commerce-sdk';

/**
 * Kibo CMS (Webiny headless CMS) read API. Entries are published content only;
 * a model's fields sit under "values". Replies are cached briefly so a page view
 * does not call the CMS for every section.
 */
export const kiboCmsInfo: AdapterInfo = {
  id: 'kibo-cms',
  label: 'Kibo CMS',
  settings: [
    { key: 'WEBINY_READ_API_URL', label: 'Read API URL', required: true },
    { key: 'WEBINY_API_SECRET', label: 'API token', secret: true, required: true },
    { key: 'WEBINY_API_TENANT', label: 'Tenant', required: true },
    { key: 'PROMO_BAR_CMS_ENTRY_ID', label: 'Promo bar entry id', required: false },
    { key: 'KIBO_CMS_GOOGLE_MAPS_MODEL_ID', label: 'Map settings entry id', required: false },
  ],
};

/* ---- Shapes of the entries we read ---- */

interface RawLink { linkText?: string | null; url?: string | null; openInNewTab?: boolean | null; hideLink?: boolean | null }
interface RawPromo {
  entryId: string;
  values: {
    showPromoBar?: boolean | null;
    description?: string | null;
    backgroundColor?: string | null;
    textColor?: string | null;
    callUsText?: string | null;
    callUsPhoneNumber?: string | null;
    marketingLinks?: (RawLink & { plainText?: string | null })[] | null;
    staticPageLinks?: RawLink[] | null;
  };
}
interface RawFooter {
  values: {
    linkGroups?: { heading?: string | null; links?: RawLink[] | null }[] | null;
    socialHeading?: string | null;
    socialLinks?: { network?: string | null; url?: string | null; hideLink?: boolean | null }[] | null;
    help?: { heading?: string | null; callText?: string | null; phoneNumber?: string | null; hours?: string | null; fax?: string | null } | null;
    copyright?: { copyrightText?: string | null; address?: string | null; trademarkText?: string | null; legalLinks?: RawLink[] | null } | null;
  };
}
interface RawBanner {
  entryId: string;
  values: {
    categoryCode?: string | null;
    enabled?: boolean | null;
    position?: string | null;
    contentType?: string | null;
    image?: string | null;
    altText?: string | null;
    linkUrl?: string | null;
    customHtml?: string | null;
    sortOrder?: number | null;
  };
}

interface RawMegaPromo {
  entryId: string;
  values: { categoryCode?: string | null; image?: string | null; altText?: string | null; linkUrl?: string | null; enabled?: boolean | null; promoType?: string | null; customHtml?: string | null };
}
interface RawMap {
  values: {
    nextPublicGoogleMapsApiKey?: string | null;
    googleMapCenterLatitude?: number | null;
    googleMapCenterLongitude?: number | null;
    googleMapCenterZoom?: number | null;
    googleMapPinIconUrl?: string | null;
    storePageSize?: number | null;
  };
}

const LINK = 'linkText url openInNewTab hideLink';
const PROMO_FIELDS = `entryId values { showPromoBar description backgroundColor textColor callUsText callUsPhoneNumber
  marketingLinks { ${LINK} plainText } staticPageLinks { ${LINK} } }`;
const FOOTER_FIELDS = `values { linkGroups { heading links { ${LINK} } } socialHeading socialLinks { network url hideLink }
  help { heading callText phoneNumber hours fax } copyright { copyrightText address trademarkText legalLinks { ${LINK} } } }`;
const BANNER_FIELDS = 'entryId values { categoryCode enabled position contentType image altText linkUrl customHtml sortOrder }';

const MEGA_FIELDS = 'entryId values { categoryCode image altText linkUrl enabled promoType customHtml }';
const MAP_FIELDS = 'values { nextPublicGoogleMapsApiKey googleMapCenterLatitude googleMapCenterLongitude googleMapCenterZoom googleMapPinIconUrl storePageSize }';

const CACHE_MS = 60_000;

/** CMS fields typed as text sometimes arrive as numbers or other values: keep only non-empty text. */
const text = (v?: unknown): string | undefined => {
  if (typeof v === 'number') return String(v);
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
};
const links = (raw?: RawLink[] | null): ContentLink[] =>
  (raw ?? [])
    .filter((l) => !l.hideLink && text(l.linkText) && text(l.url))
    .map((l) => ({ label: (l.linkText as string).trim(), url: (l.url as string).trim(), newTab: Boolean(l.openInNewTab) }));
/** Only #rgb / #rrggbb colours reach the page's style attribute. */
const colour = (v?: string | null) => (v && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim()) ? v.trim() : undefined);

export function createKiboCms(settings: AdapterSettings): ContentSource {
  requireSettings(kiboCmsInfo, settings);
  const url = (settings['WEBINY_READ_API_URL'] as string).replace(/\/$/, '');
  const token = settings['WEBINY_API_SECRET'] as string;
  const tenant = settings['WEBINY_API_TENANT'] as string;
  const promoEntryId = settings['PROMO_BAR_CMS_ENTRY_ID'];
  const mapEntryId = settings['KIBO_CMS_GOOGLE_MAPS_MODEL_ID'];
  const cache = new Map<string, { at: number; value: Promise<unknown> }>();

  async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'x-tenant': tenant },
      body: JSON.stringify({ query, variables }),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Kibo CMS ${res.status}`);
    const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (body.errors?.length || !body.data) throw new Error(`Kibo CMS: ${body.errors?.map((e) => e.message).join('; ') ?? 'empty reply'}`);
    return body.data;
  }

  /** Caches a successful reply for a minute; a failed one is retried on the next call. */
  function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>;
    const value = load();
    cache.set(key, { at: Date.now(), value });
    value.catch(() => cache.delete(key));
    return value;
  }

  const allBanners = () =>
    cached('banners', async () => {
      const data = await gql<{ list: { data: RawBanner[] } }>(`query { list: listCategoryPlpContents(limit: 200) { data { ${BANNER_FIELDS} } } }`);
      return data.list.data;
    });

  return {
    id: kiboCmsInfo.id,
    label: kiboCmsInfo.label,

    getPromoBar: () =>
      cached('promo', async (): Promise<PromoBarContent | null> => {
        let entry: RawPromo | null | undefined;
        if (promoEntryId) {
          const data = await gql<{ get: { data: RawPromo | null } }>(
            `query ($id: String!) { get: getPromoBarContent(where: { entryId: $id }) { data { ${PROMO_FIELDS} } } }`,
            { id: promoEntryId },
          );
          entry = data.get.data;
        } else {
          const data = await gql<{ list: { data: RawPromo[] } }>(`query { list: listPromoBarContents(limit: 1) { data { ${PROMO_FIELDS} } } }`);
          entry = data.list.data[0];
        }
        const v = entry?.values;
        if (!v || v.showPromoBar === false) return null;
        const marketing = v.marketingLinks ?? [];
        return {
          text: text(marketing.find((l) => text(l.plainText))?.plainText) ?? text(v.description),
          links: links(marketing),
          utilityLinks: links(v.staticPageLinks),
          phoneLabel: text(v.callUsText),
          phoneNumber: text(v.callUsPhoneNumber)?.replace(/[^\d+]/g, ''),
          backgroundColor: colour(v.backgroundColor),
          textColor: colour(v.textColor),
        };
      }),

    getFooter: () =>
      cached('footer', async (): Promise<FooterContent | null> => {
        const data = await gql<{ list: { data: RawFooter[] } }>(`query { list: listSiteFooters(limit: 1) { data { ${FOOTER_FIELDS} } } }`);
        const v = data.list.data[0]?.values;
        if (!v) return null;
        return {
          linkGroups: (v.linkGroups ?? [])
            .map((g) => ({ heading: text(g.heading) ?? '', links: links(g.links) }))
            .filter((g) => g.heading || g.links.length),
          socialHeading: text(v.socialHeading),
          socialLinks: (v.socialLinks ?? [])
            .filter((s) => !s.hideLink && text(s.network) && text(s.url))
            .map((s) => ({ network: (s.network as string).trim(), url: (s.url as string).trim() })),
          help: v.help
            ? { heading: text(v.help.heading), callText: text(v.help.callText), phoneNumber: text(v.help.phoneNumber), hours: text(v.help.hours), fax: text(v.help.fax) }
            : undefined,
          copyright: v.copyright
            ? { text: text(v.copyright.copyrightText), address: text(v.copyright.address), trademark: text(v.copyright.trademarkText), legalLinks: links(v.copyright.legalLinks) }
            : undefined,
        };
      }),

    async getCategoryBanners(categoryKeys) {
      const keys = new Set(categoryKeys.filter(Boolean).map((k) => k.toLowerCase()));
      if (!keys.size) return [];
      return (await allBanners())
        .filter((b) => b.values.enabled !== false && keys.has(String(b.values.categoryCode ?? '').toLowerCase()))
        .map((b): CategoryBanner => {
          const v = b.values;
          const html = v.contentType === 'html' ? text(v.customHtml) : undefined;
          return {
            id: b.entryId,
            categoryCode: String(v.categoryCode),
            position: v.position === 'bottom' ? 'bottom' : 'top',
            kind: html ? 'html' : 'image',
            imageUrl: text(v.image),
            altText: text(v.altText),
            linkUrl: text(v.linkUrl),
            html,
            sortOrder: v.sortOrder ?? 0,
          };
        })
        .filter((b) => b.html || b.imageUrl)
        .sort((a, b) => a.sortOrder - b.sortOrder);
    },

    getMegaMenuPromos: () =>
      cached('mega', async (): Promise<MegaMenuPromo[]> => {
        const data = await gql<{ list: { data: RawMegaPromo[] } }>(`query { list: listMegaMenuPromos(limit: 100) { data { ${MEGA_FIELDS} } } }`);
        return data.list.data
          .filter((p) => p.values.enabled !== false && text(p.values.categoryCode))
          .map((p): MegaMenuPromo => {
            const v = p.values;
            const html = v.promoType === 'html' ? text(v.customHtml) : undefined;
            return {
              id: p.entryId,
              categoryCode: String(v.categoryCode),
              kind: html ? 'html' : 'image',
              imageUrl: text(v.image),
              altText: text(v.altText),
              linkUrl: text(v.linkUrl),
              html,
            };
          })
          .filter((p) => p.html || p.imageUrl);
      }),

    getLabels: () =>
      cached('labels', async (): Promise<StoreLabels | null> => {
        const data = await gql<{ get: { data: { values: { item?: string | null; inStock?: string | null; outOfStock?: string | null } } | null } }>(
          'query { get: getProductListingLabels { data { values { item inStock outOfStock } } } }',
        );
        const v = data.get.data?.values;
        return v ? { itemNumber: text(v.item), inStock: text(v.inStock), outOfStock: text(v.outOfStock) } : null;
      }),

    getMapSettings: () =>
      cached('map', async (): Promise<MapSettings | null> => {
        let entry: RawMap | null | undefined;
        if (mapEntryId) {
          const data = await gql<{ get: { data: RawMap | null } }>(
            `query ($id: String!) { get: getMapInfo(where: { entryId: $id }) { data { ${MAP_FIELDS} } } }`,
            { id: mapEntryId },
          );
          entry = data.get.data;
        } else {
          const data = await gql<{ list: { data: RawMap[] } }>(`query { list: listMapInfos(limit: 1) { data { ${MAP_FIELDS} } } }`);
          entry = data.list.data[0];
        }
        const v = entry?.values;
        if (!v) return null;
        const num = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? n : fallback);
        return {
          apiKey: text(v.nextPublicGoogleMapsApiKey),
          center: { lat: num(v.googleMapCenterLatitude, 39.8), lng: num(v.googleMapCenterLongitude, -98.6) },
          zoom: Math.min(20, Math.max(1, Math.round(num(v.googleMapCenterZoom, 4)))),
          pinIconUrl: text(v.googleMapPinIconUrl),
          pageSize: Math.min(50, Math.max(1, Math.round(num(v.storePageSize, 10)))),
        };
      }),
  };
}
