import { NextResponse, type NextRequest } from 'next/server';
import { api, seg } from '../../../lib/api';
import { currentStore } from '../../../lib/request';

/** Live search suggestions for the store header's search box (served by the catalog service). */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  if (q.length < 1) return NextResponse.json({ items: [], total: 0 });

  try {
    const store = await currentStore();
    if (!store) return NextResponse.json({ items: [], total: 0 });
    return NextResponse.json(await api.get(`/catalog/stores/${seg(store.id)}/search/suggest?${new URLSearchParams({ q })}`));
  } catch {
    return NextResponse.json({ items: [], total: 0 });
  }
}
