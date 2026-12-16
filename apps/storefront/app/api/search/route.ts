import { NextResponse, type NextRequest } from 'next/server';
import { formatMoney } from '@trika/commerce-sdk';
import { currentStore } from '../../../lib/request';
import { adapterFor } from '../../../lib/stores';

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (q.length < 1) return NextResponse.json({ items: [], total: 0 });

  const store = await currentStore();
  if (!store) return NextResponse.json({ items: [], total: 0 });

  try {
    const adapter = await adapterFor(store);
    const list = await adapter.listProducts({ text: q, pageSize: 6 });
    return NextResponse.json({
      total: list.total,
      items: list.items.map((p) => ({
        id: p.id,
        slug: p.slug,
        name: p.name,
        brand: p.brand,
        price: formatMoney(p.price),
        image: p.images[0]?.url,
      })),
    });
  } catch {
    return NextResponse.json({ items: [], total: 0 });
  }
}
