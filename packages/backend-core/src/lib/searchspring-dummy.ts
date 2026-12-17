/**
 * Dummy Searchspring data source.
 *
 * Returns responses in the shape of Searchspring's Search API
 * (GET https://{siteId}.a.searchspring.io/api/search/search.json), so the
 * mapping in custom-adapter.ts stays the same when this is swapped for a real
 * fetch. Nothing here talks to the network.
 */

export interface SearchspringResult {
  uid: string;
  sku: string;
  name: string;
  brand: string;
  /** Searchspring sends prices as strings. */
  price: string;
  msrp?: string;
  imageUrl: string;
  thumbnailImageUrl: string;
  url: string;
  description: string;
  ss_in_stock: '0' | '1';
  /** "Parent>Child" paths, as in Searchspring's categories_hierarchy field. */
  categories_hierarchy: string[];
  ss_collections: string[];
  ss_date_added: string;
}

export interface SearchspringFacet {
  field: string;
  label: string;
  type: 'value';
  values: { value: string; label: string; count: number; active: boolean }[];
}

export interface SearchspringResponse {
  pagination: { totalResults: number; currentPage: number; perPage: number; totalPages: number };
  results: SearchspringResult[];
  facets: SearchspringFacet[];
  sorting: { options: { field: string; direction: 'asc' | 'desc'; label: string }[] };
  merchandising: { redirect: string; content: Record<string, string[]>; campaigns: { id: string; title: string }[] };
  breadcrumbs: { field: string; label: string; filterLabel: string; filterValue: string }[];
}

export interface SearchspringParams {
  q?: string;
  page?: number;
  resultsPerPage?: number;
  /** e.g. { categories_hierarchy: ['Outdoor'], brand: ['Trailmark'] } (Searchspring's filter.<field> params). */
  filters?: Record<string, string[]>;
  /** e.g. { price: 'asc' } (Searchspring's sort.<field> param). */
  sort?: Record<string, 'asc' | 'desc'>;
}

function swatch(label: string, color: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='750' viewBox='0 0 600 750'><rect width='600' height='750' fill='${color}'/><text x='300' y='370' font-family='Arial, sans-serif' font-size='34' fill='#ffffff' text-anchor='middle'>${label}</text><text x='300' y='420' font-family='Arial, sans-serif' font-size='18' fill='#ffffffaa' text-anchor='middle'>via Searchspring (demo)</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

interface Seed {
  name: string;
  brand: string;
  price: number;
  msrp?: number;
  category: string;
  color: string;
  collections: string[];
  inStock?: boolean;
}

const SEEDS: Seed[] = [
  { name: 'Alpine Shell Jacket', brand: 'Trailmark', price: 189, msrp: 240, category: 'Outdoor>Jackets', color: '#2a9d8f', collections: ['new', 'sale'] },
  { name: 'Ridge Down Vest', brand: 'Trailmark', price: 129, category: 'Outdoor>Jackets', color: '#264653', collections: ['bestsellers'] },
  { name: 'Summit 40L Pack', brand: 'Northpeak', price: 149, category: 'Outdoor>Packs', color: '#e76f51', collections: ['bestsellers'] },
  { name: 'Day Hiker 22L', brand: 'Northpeak', price: 79, msrp: 95, category: 'Outdoor>Packs', color: '#f4a261', collections: ['sale'] },
  { name: 'Trail Runner GTX', brand: 'Strata', price: 135, category: 'Footwear>Trail', color: '#457b9d', collections: ['new', 'bestsellers'] },
  { name: 'Canyon Approach Shoe', brand: 'Strata', price: 119, category: 'Footwear>Trail', color: '#1d3557', collections: ['new'] },
  { name: 'Camp Slide Sandal', brand: 'Strata', price: 45, category: 'Footwear>Casual', color: '#a8dadc', collections: ['sale'], inStock: false },
  { name: 'Merino Base Layer', brand: 'Woolwise', price: 85, category: 'Apparel>Base Layers', color: '#6d597a', collections: ['bestsellers'] },
  { name: 'Thermal Leggings', brand: 'Woolwise', price: 69, category: 'Apparel>Base Layers', color: '#b56576', collections: ['new'] },
  { name: 'Quick-Dry Tee', brand: 'Trailmark', price: 32, category: 'Apparel>Tops', color: '#e56b6f', collections: ['bestsellers'] },
  { name: 'Titanium Camp Mug', brand: 'Northpeak', price: 28, category: 'Gear>Camp Kitchen', color: '#6c757d', collections: ['new'] },
  { name: 'LED Headlamp 400', brand: 'Northpeak', price: 49, msrp: 60, category: 'Gear>Lighting', color: '#212529', collections: ['sale', 'bestsellers'] },
];

export const SEARCHSPRING_PRODUCTS: SearchspringResult[] = SEEDS.map((s, i) => {
  const sku = `SS-${String(1001 + i)}`;
  const parts = s.category.split('>');
  return {
    uid: sku,
    sku,
    name: s.name,
    brand: s.brand,
    price: s.price.toFixed(2),
    msrp: s.msrp?.toFixed(2),
    imageUrl: swatch(s.name, s.color),
    thumbnailImageUrl: swatch(s.name, s.color),
    url: `/p/${slugify(s.name)}`,
    description: `${s.name} by ${s.brand}. Demo product served from the Searchspring integration (dummy data).`,
    ss_in_stock: s.inStock === false ? '0' : '1',
    // Searchspring lists every level of the path: ["Outdoor", "Outdoor>Jackets"].
    categories_hierarchy: parts.map((_, n) => parts.slice(0, n + 1).join('>')),
    ss_collections: s.collections,
    ss_date_added: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
  };
});

function facet(field: string, label: string, items: SearchspringResult[], pick: (r: SearchspringResult) => string[], active: string[] = []): SearchspringFacet {
  const counts = new Map<string, number>();
  items.forEach((r) => pick(r).forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1)));
  return {
    field,
    label,
    type: 'value',
    values: [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value.split('>').pop() ?? value, count, active: active.includes(value) })),
  };
}

/** Mimics Searchspring's search endpoint against the dummy catalogue. */
export async function searchspringDummySearch(params: SearchspringParams): Promise<SearchspringResponse> {
  const page = Math.max(1, params.page ?? 1);
  const perPage = Math.max(1, params.resultsPerPage ?? 24);
  const filters = params.filters ?? {};
  let items = [...SEARCHSPRING_PRODUCTS];

  if (params.q) {
    const terms = params.q.toLowerCase().split(/\s+/).filter(Boolean);
    items = items.filter((r) => {
      const hay = `${r.name} ${r.brand} ${r.categories_hierarchy.join(' ')}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }
  for (const field of ['categories_hierarchy', 'ss_collections', 'uid'] as const) {
    const wanted = filters[field];
    if (wanted?.length) {
      items = items.filter((r) => {
        const value = r[field];
        return (Array.isArray(value) ? value : [value]).some((v) => wanted.includes(v));
      });
    }
  }

  // Facets are counted before the brand filter so other brands stay selectable.
  const facets = [
    facet('brand', 'Brand', items, (r) => [r.brand], filters['brand']),
    facet('categories_hierarchy', 'Category', items, (r) => r.categories_hierarchy, filters['categories_hierarchy']),
  ];
  if (filters['brand']?.length) items = items.filter((r) => filters['brand']?.includes(r.brand));

  const [sortField, sortDir] = Object.entries(params.sort ?? {})[0] ?? [];
  if (sortField) {
    const dir = sortDir === 'desc' ? -1 : 1;
    items.sort((a, b) => {
      if (sortField === 'price') return (Number(a.price) - Number(b.price)) * dir;
      if (sortField === 'ss_date_added') return a.ss_date_added.localeCompare(b.ss_date_added) * dir;
      return a.name.localeCompare(b.name) * dir;
    });
  }

  const start = (page - 1) * perPage;
  return {
    pagination: { totalResults: items.length, currentPage: page, perPage, totalPages: Math.max(1, Math.ceil(items.length / perPage)) },
    results: items.slice(start, start + perPage),
    facets,
    sorting: {
      options: [
        { field: 'relevance', direction: 'desc', label: 'Best match' },
        { field: 'price', direction: 'asc', label: 'Price: low to high' },
        { field: 'price', direction: 'desc', label: 'Price: high to low' },
        { field: 'ss_date_added', direction: 'desc', label: 'Newest' },
      ],
    },
    merchandising: { redirect: '', content: {}, campaigns: [] },
    breadcrumbs: Object.entries(filters).flatMap(([field, values]) =>
      values.map((v) => ({ field, label: field, filterLabel: field, filterValue: v })),
    ),
  };
}
