import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { PageRenderer, type RenderContext } from '@trika/components';
import { getSessionUser } from '../../lib/auth';
import { adapterFor, isBuiltInDemoStore, listStores } from '../../lib/stores';
import { currentCartId, currentStore } from '../../lib/request';
import { getSiteForRequest } from '../../lib/site-store';
import { cmsContext } from '../../lib/cms';
import { matchRoute, resolveSections } from '../../lib/resolve';
import { LandingPage } from '../landing-page';
import { NotConnected, StoreShell } from '../store-shell';
import { canManageStore, filterManageable } from '../../lib/studio-access';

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
    return { title: 'Trika Technologies · NexGen' };
  }
  const store = await currentStore();
  if (!store) return { title: 'Trika Technologies · NexGen' };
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

  const [cookieStore, headerList] = await Promise.all([cookies(), headers()]);
  const embedPreviewCookie = cookieStore.get('embed_preview')?.value;
  const referer = headerList.get('referer') ?? '';
  const isIframe = headerList.get('sec-fetch-dest') === 'iframe';
  const isEmbedReq =
    query['embed'] === '1' ||
    isIframe ||
    Boolean(embedPreviewCookie) ||
    Boolean(headerList.get('x-store-id')) ||
    /\/studio\/[^/]+\/edit/.test(referer);

  // Plain "/" without "?store=" renders the Trika LandingPage only outside embedded edit previews.
  if (slug.length === 0 && !query['store'] && !isEmbedReq) {
    const [user, stores] = await Promise.all([getSessionUser(), listStores().catch(() => [])]);
    const nonDemo = stores.filter((s) => !isBuiltInDemoStore(s.id));
    const userStores = user ? await filterManageable(user, nonDemo) : [];
    return <LandingPage user={user} storeCount={userStores.length} />;
  }

  const store = await currentStore();
  if (!store) {
    if (isEmbedReq) notFound();
    redirect('/');
  }

  const previewCookie = cookieStore.get('preview_store')?.value;
  const isFromEdit = /\/studio\/[^/]+\/edit/.test(referer);
  const isEmbed = query['embed'] === '1' || (isFromEdit && query['preview'] !== 'live' && embedPreviewCookie === store.id);
  if (isEmbed) query['embed'] = '1';
  const wantsDraft =
    query['preview'] === 'draft' ||
    (query['preview'] !== 'live' && (embedPreviewCookie === store.id || (!isEmbed && previewCookie === store.id)));
  // An unpublished draft is shown only to someone who may manage the store; everyone else sees the live site.
  const preview = wantsDraft && (await canManageStore(await getSessionUser(), store.id));
  const site = await getSiteForRequest(store, preview);
  const match = matchRoute(slug, site, store);
  if (!match) notFound();

  let adapter: Awaited<ReturnType<typeof adapterFor>>;
  try {
    adapter = await adapterFor(store);
  } catch (error) {
    const connectErr = query['connectError'];
    const msg = connectErr ? `${(error as Error).message} (${connectErr})` : (error as Error).message;
    return <NotConnected store={store} message={msg} returnTo={`/?store=${store.id}`} />;
  }

  const cartId = await currentCartId(store.id);
  // The page's data, the category name for listing headings and the CMS wording, fetched together.
  const [body, category, cmsCtx] = await Promise.all([
    resolveSections(match.page.sections, adapter, match, query, cartId),
    match.categorySlug ? adapter.getCategory(match.categorySlug).catch(() => null) : Promise.resolve(null),
    cmsContext(store),
  ]);
  if (category) query['categoryName'] = category.name;

  const context: RenderContext = {
    storeId: store.id,
    storeName: store.name,
    preview,
    path: `/${slug.join('/')}`,
    searchParams: query,
    ...cmsCtx,
  };

  return (
    <StoreShell store={store} site={site} adapter={adapter} match={match} context={context} cartId={cartId} preview={preview}>
      <PageRenderer layout={match.page.layout} items={body} context={context} />
    </StoreShell>
  );
}
