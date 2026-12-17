import { NextResponse, type NextRequest } from 'next/server';
import { apiFetch, ApiError, seg } from '../../../../../lib/api';

/** The store's code as a ZIP, built by the studio service. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  try {
    const res = await apiFetch(`/studio/stores/${seg(storeId)}/export`);
    return new NextResponse(res.body, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': res.headers.get('content-disposition') ?? `attachment; filename="${storeId}-ddd-storefront.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    return NextResponse.json({ error: (error as Error).message }, { status: status === 404 ? 404 : 502 });
  }
}
