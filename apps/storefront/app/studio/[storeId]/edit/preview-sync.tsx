'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

interface PageSummary {
  id: string;
  type: string;
  path?: string;
  sectionIds: string[];
}

interface Props {
  storeId: string;
  currentPageKey: string;
  pages: PageSummary[];
  headerSectionIds: string[];
  footerSectionIds: string[];
}

/** Builder views that are not a page: route changes in the preview do not switch away from them. */
const NON_PAGE_VIEWS = ['header', 'footer', 'theme', 'vtex', 'kibo', 'architecture', 'integrations', 'new-page'];

function matchPageId(pathname: string, pages: PageSummary[]): string | undefined {
  if (pathname === '/') return pages.find((p) => p.type === 'home')?.id;
  if (pathname === '/c' || pathname.startsWith('/c/')) return pages.find((p) => p.type === 'plp')?.id;
  if (pathname.startsWith('/p/')) return pages.find((p) => p.type === 'pdp')?.id;
  if (pathname === '/search') return pages.find((p) => p.type === 'search')?.id;
  if (pathname === '/cart') return pages.find((p) => p.type === 'cart')?.id;
  return pages.find((p) => p.type === 'content' && p.path === pathname)?.id;
}

/** The builder page (a page id, "header" or "footer") that owns a section. */
function pageForSection(sectionId: string, pathname: string, props: Props): string | undefined {
  if (props.headerSectionIds.includes(sectionId)) return 'header';
  if (props.footerSectionIds.includes(sectionId)) return 'footer';
  // Prefer the page the preview is showing; section ids can repeat across pages.
  const routed = matchPageId(pathname, props.pages);
  if (routed && props.pages.find((p) => p.id === routed)?.sectionIds.includes(sectionId)) return routed;
  return props.pages.find((p) => p.sectionIds.includes(sectionId))?.id;
}

/**
 * Keeps the builder in step with the draft preview iframe:
 * - trika:preview-route   — the shopper navigated; switch the builder to that page.
 * - trika:select-section  — a block was clicked in "Edit content" mode; open its editor.
 */
export function PreviewSync(props: Props) {
  const { storeId, currentPageKey, pages } = props;
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const pathname = typeof e.data?.pathname === 'string' ? e.data.pathname : '/';

      if (e.data?.type === 'trika:select-section' && typeof e.data.sectionId === 'string') {
        const pageKey = pageForSection(e.data.sectionId, pathname, props);
        if (!pageKey) return;
        const alreadySelected = searchParams.get('section') === e.data.sectionId && currentPageKey === pageKey;
        const params = new URLSearchParams({ page: pageKey, previewPath: pathname, sync: '1' });
        if (!alreadySelected) params.set('section', e.data.sectionId);
        router.replace(`/studio/${storeId}/edit?${params}`, { scroll: false });
        return;
      }

      if (e.data?.type !== 'trika:preview-route') return;
      if (NON_PAGE_VIEWS.includes(currentPageKey)) return;
      const matchedId = matchPageId(pathname, pages);
      if (!matchedId || matchedId === currentPageKey) return;

      const params = new URLSearchParams({ page: matchedId, previewPath: pathname, sync: '1' });
      router.replace(`/studio/${storeId}/edit?${params}`, { scroll: false });
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // props holds the section maps; they change only when the draft does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId, currentPageKey, pages, router, searchParams, props.headerSectionIds, props.footerSectionIds]);

  return null;
}

/** Scrolls the element with the given id into view when mounted (used for the section picked in the preview). */
export function ScrollIntoView({ targetId }: { targetId: string }) {
  useEffect(() => {
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [targetId]);
  return null;
}
