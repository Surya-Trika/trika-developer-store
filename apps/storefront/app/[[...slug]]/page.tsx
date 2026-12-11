import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { CSSProperties } from 'react';
import { PageRenderer, SectionList, type RenderContext } from '@trika/components';
import type { Theme } from '@trika/page-schema';
import { adapterFor } from '../../lib/stores';
import { currentCartId, currentStore } from '../../lib/request';
import { getPublishedSite } from '../../lib/site-store';
import { matchRoute, resolveSections } from '../../lib/resolve';

// Every request renders from the store's current selection and published pages.
export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ slug?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function themeStyle(theme: Theme): CSSProperties {
  return {
    ['--ts-primary' as string]: theme.primary,
    ['--ts-accent' as string]: theme.accent,
    ['--ts-bg' as string]: theme.background,
    ['--ts-text' as string]: theme.text,
    ['--ts-radius' as string]: `${theme.radius}px`,
    ['--ts-font' as string]: theme.font === 'serif' ? 'Georgia, "Times New Roman", serif' : 'system-ui, -apple-system, "Segoe UI", sans-serif',
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const store = await currentStore();
  if (!store) return { title: 'Trika Developer Store' };
  const { slug = [] } = await params;
  const site = await getPublishedSite(store);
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

  const site = await getPublishedSite(store);
  const match = matchRoute(slug, site, store);
  if (!match) notFound();

  let adapter;
  try {
    adapter = adapterFor(store);
  } catch (error) {
    return (
      <main className="ts-setup-error">
        <h1>{store.name} is not connected yet</h1>
        <p>{(error as Error).message}</p>
        <p>Add the missing values to the environment and reload.</p>
      </main>
    );
  }

  const cartId = await currentCartId(store.id);
  const [header, body, footer] = await Promise.all([
    resolveSections(site.chrome.header, adapter, match, query, cartId),
    resolveSections(match.page.sections, adapter, match, query, cartId),
    resolveSections(site.chrome.footer, adapter, match, query, cartId),
  ]);

  // Give listing sections the category name for their heading.
  if (match.categorySlug) {
    const category = await adapter.getCategory(match.categorySlug).catch(() => null);
    if (category) query['categoryName'] = category.name;
  }

  const context: RenderContext = { storeName: store.name, path: `/${slug.join('/')}`, searchParams: query };

  return (
    <div className="ts-site" style={themeStyle(site.theme)} data-store={store.id} data-site-version={site.version}>
      <SectionList items={header} context={context} />
      <main className="ts-main">
        <PageRenderer layout={match.page.layout} items={body} context={context} />
      </main>
      <SectionList items={footer} context={context} />
    </div>
  );
}
