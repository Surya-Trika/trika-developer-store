'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

interface PageSummary {
  id: string;
  type: string;
  path?: string;
}

interface Props {
  storeId: string;
  currentPageKey: string;
  pages: PageSummary[];
}

function matchPageId(pathname: string, pages: PageSummary[]): string | undefined {
  if (pathname === '/') return pages.find((p) => p.type === 'home')?.id;
  if (pathname === '/c' || pathname.startsWith('/c/')) return pages.find((p) => p.type === 'plp')?.id;
  if (pathname.startsWith('/p/')) return pages.find((p) => p.type === 'pdp')?.id;
  if (pathname === '/search') return pages.find((p) => p.type === 'search')?.id;
  if (pathname === '/cart') return pages.find((p) => p.type === 'cart')?.id;
  return pages.find((p) => p.type === 'content' && p.path === pathname)?.id;
}

export function PreviewSync({ storeId, currentPageKey, pages }: Props) {
  const router = useRouter();

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type !== 'trika:preview-route') return;
      if (['header', 'footer', 'theme', 'vtex', 'kibo'].includes(currentPageKey)) return;

      const pathname = typeof e.data.pathname === 'string' ? e.data.pathname : '/';
      const matchedId = matchPageId(pathname, pages);
      if (!matchedId || matchedId === currentPageKey) return;

      const params = new URLSearchParams({ page: matchedId, previewPath: pathname, sync: '1' });
      router.replace(`/studio/${storeId}/edit?${params}`, { scroll: false });
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [storeId, currentPageKey, pages, router]);

  return null;
}
