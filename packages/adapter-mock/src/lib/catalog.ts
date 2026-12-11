import { money, type Category, type Product } from '@trika/commerce-sdk';

const CURRENCY = 'USD';

/** Simple SVG swatch so the mock store works offline, without image hosting. */
function swatch(label: string, color: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='750' viewBox='0 0 600 750'><rect width='600' height='750' fill='${color}'/><text x='300' y='390' font-family='Arial, sans-serif' font-size='36' fill='#ffffff' text-anchor='middle'>${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const categories: Category[] = [
  { id: 'c-women', slug: 'women', name: 'Women' },
  { id: 'c-men', slug: 'men', name: 'Men' },
  { id: 'c-accessories', slug: 'accessories', name: 'Accessories' },
];

interface Seed {
  name: string;
  brand: string;
  price: number;
  listPrice?: number;
  category: string;
  color: string;
  collections: string[];
  inStock?: boolean;
}

const seeds: Seed[] = [
  { name: 'Linen Wrap Dress', brand: 'Nora', price: 89, listPrice: 120, category: 'c-women', color: '#b5838d', collections: ['new', 'sale'] },
  { name: 'Silk Midi Skirt', brand: 'Nora', price: 74, category: 'c-women', color: '#6d6875', collections: ['new'] },
  { name: 'Cropped Denim Jacket', brand: 'Rowe', price: 98, category: 'c-women', color: '#3d5a80', collections: ['bestsellers'] },
  { name: 'Ribbed Knit Top', brand: 'Rowe', price: 39, category: 'c-women', color: '#e5989b', collections: ['bestsellers'] },
  { name: 'Wool Overcoat', brand: 'Atlas', price: 210, listPrice: 260, category: 'c-men', color: '#283618', collections: ['sale'] },
  { name: 'Oxford Shirt', brand: 'Atlas', price: 58, category: 'c-men', color: '#457b9d', collections: ['new', 'bestsellers'] },
  { name: 'Chino Trousers', brand: 'Atlas', price: 69, category: 'c-men', color: '#a68a64', collections: ['bestsellers'] },
  { name: 'Merino Crew Sweater', brand: 'Rowe', price: 95, category: 'c-men', color: '#264653', collections: ['new'], inStock: false },
  { name: 'Leather Tote Bag', brand: 'Kade', price: 145, category: 'c-accessories', color: '#7f5539', collections: ['bestsellers'] },
  { name: 'Canvas Sneakers', brand: 'Kade', price: 65, listPrice: 80, category: 'c-accessories', color: '#adb5bd', collections: ['sale'] },
  { name: 'Silk Scarf', brand: 'Nora', price: 45, category: 'c-accessories', color: '#d4a373', collections: ['new'] },
  { name: 'Aviator Sunglasses', brand: 'Kade', price: 120, category: 'c-accessories', color: '#212529', collections: ['new', 'bestsellers'] },
];

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export interface MockProduct extends Product {
  collections: string[];
  createdOrder: number;
}

export const products: MockProduct[] = seeds.map((s, i) => {
  const slug = slugify(s.name);
  return {
    id: `p-${i + 1}`,
    slug,
    name: s.name,
    brand: s.brand,
    description: `${s.name} by ${s.brand}. Sample product from the mock catalog.`,
    price: money(s.price, CURRENCY),
    listPrice: s.listPrice ? money(s.listPrice, CURRENCY) : undefined,
    images: [{ url: swatch(s.name, s.color), alt: s.name }],
    inStock: s.inStock ?? true,
    categoryIds: [s.category],
    defaultVariantId: `p-${i + 1}`,
    collections: s.collections,
    createdOrder: i,
  };
});
