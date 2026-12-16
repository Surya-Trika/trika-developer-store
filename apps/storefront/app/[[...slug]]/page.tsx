import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import type { CommerceAdapter } from '@trika/commerce-sdk';
import { PageRenderer, type RenderContext } from '@trika/components';
import { getSessionUser } from '../../lib/auth';
import { adapterFor, isBuiltInDemoStore, listStores } from '../../lib/stores';
import { currentCartId, currentStore } from '../../lib/request';
import { getSiteForRequest } from '../../lib/site-store';
import { matchRoute, resolveSections } from '../../lib/resolve';
import { LandingPage } from '../landing-page';
import { NotConnected, StoreShell } from '../store-shell';

// Every request renders from the store's current selection and published pages.
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug = [] } = await params;
  const rawParams = await searchParams;
  if (slug.length === 0 && !rawParams['store']) {
    return { title: 'Trika Technologies Developer Store' };
  }
  const store = await currentStore();
  if (!store) return { title: 'Trika Technologies Developer Store' };
  const site = await getSiteForRequest(store, false);
  const match = matchRoute(slug, site, store);
  return { title: match ? `${match.page.title} | ${store.name}` : store.name };
}

export default async function StorePage({ params, searchParams }: Props) {
  const { slug = [] } = await params;
  const rawParams = await searchParams;
  const query = Object.fromEntries(
    Object.entries(rawParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  ) as Record<string, string | undefined>;

  // Plain "/" without "?store=" always renders the Trika Technologies Developer Store homepage.
  if (slug.length === 0 && !query['store']) {
    const [user, stores] = await Promise.all([getSessionUser(), listStores()]);
    const userStores = stores.filter((s) => !isBuiltInDemoStore(s.id));
    return <LandingPage user={user} storeCount={userStores.length} />;
  }

  const store = await currentStore();
  if (!store) redirect('/');

  const previewCookie = (await cookies()).get('preview_store')?.value;
  const preview =
    query['preview'] === 'draft' ||
    (query['preview'] !== 'live' && query['embed'] !== '1' && previewCookie === store.id);
  const site = await getSiteForRequest(store, preview);
  const match = matchRoute(slug, site, store);
  if (!match) notFound();

  let adapter: CommerceAdapter;
  try {
    adapter = await adapterFor(store);
  } catch (error) {
    const connectErr = query['connectError'];
    const msg = connectErr ? `${(error as Error).message} (${connectErr})` : (error as Error).message;
    return <NotConnected store={store} message={msg} returnTo={`/?store=${store.id}`} />;
  }

  const cartId = await currentCartId(store.id);
  const body = await resolveSections(match.page.sections, adapter, match, query, cartId);

  // Give listing sections the category name for their heading.
  if (match.categorySlug) {
    const category = await adapter.getCategory(match.categorySlug).catch(() => null);
    if (category) query['categoryName'] = category.name;
  }

  const context: RenderContext = { storeId: store.id, storeName: store.name, preview, path: `/${slug.join('/')}`, searchParams: query };

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={match} context={context} cartId={cartId} preview={preview}>
      <PageRenderer layout={match.page.layout} items={body} context={context} />
    </StoreShell>
  );
}
