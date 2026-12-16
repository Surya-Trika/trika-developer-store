import { NextResponse, type NextRequest } from 'next/server';
import { buildDddStorefrontZip } from '../../../../../lib/export-ddd';
import { loadStoreSecrets } from '../../../../../lib/secrets';
import { getSiteForRequest } from '../../../../../lib/site-store';
import { getStore } from '../../../../../lib/stores';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const store = await getStore(storeId);
  if (!store) {
    return NextResponse.json({ error: 'Store not found' }, { status: 404 });
  }

  const [site, secrets] = await Promise.all([
    getSiteForRequest(store, false),
    store.stack.hasCredentials ? loadStoreSecrets(store.id).catch(() => ({})) : Promise.resolve({}),
  ]);
  const bytes = await buildDddStorefrontZip(store, site, secrets);

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${store.id}-ddd-storefront.zip"`,
      'Cache-Control': 'no-store',
    },
  });
}
