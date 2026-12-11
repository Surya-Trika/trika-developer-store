import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { CommerceAdapter } from '@trika/commerce-sdk';
import { PageRenderer, type RenderContext } from '@trika/components';
import { adapterFor } from '../../lib/stores';
import { currentCartId, currentStore } from '../../lib/request';
import { getSiteForRequest } from '../../lib/site-store';
import { matchRoute, resolveSections } from '../../lib/resolve';
import { NotConnected, StoreShell } from '../store-shell';

// Every request renders from the store's current selection and published pages.
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await currentStore();
  if (!store) return { title: 'Trika Developer Store' };
  const { slug = [] } = await params;
  const site = await getSiteForRequest(store, false);
  const match = matchRoute(slug, site, store);
  return { title: match ? `${match.page.title} | ${store.name}` : store.name };
}

export default async function StorePage({ params, searchParams }: Props) {
  const store = await currentStore();
  // No store chosen yet: send the visitor to the Studio to create one.
  if (!store) redirect('/studio');
  const { slug = [] } = await params;
  const rawParams = await searchParams;
  const query = Object.fromEntries(
    Object.entries(rawParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  ) as Record<string, string | undefined>;

  const preview = query['preview'] === 'draft';
  const site = await getSiteForRequest(store, preview);
  const match = matchRoute(slug, site, store);
  if (!match) notFound();

  let adapter: CommerceAdapter;
  try {
    adapter = await adapterFor(store);
  } catch (error) {
    return <NotConnected store={store} message={(error as Error).message} />;
  }

  const cartId = await currentCartId(store.id);
  const body = await resolveSections(match.page.sections, adapter, match, query, cartId);

  // Give listing sections the category name for their heading.
  if (match.categorySlug) {
    const category = await adapter.getCategory(match.categorySlug).catch(() => null);
    if (category) query['categoryName'] = category.name;
  }

  const context: RenderContext = { storeName: store.name, path: `/${slug.join('/')}`, searchParams: query };

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={match} context={context} cartId={cartId} preview={preview}>
      <PageRenderer layout={match.page.layout} items={body} context={context} />
    </StoreShell>
  );
}
