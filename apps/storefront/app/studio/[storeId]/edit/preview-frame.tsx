'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

interface Props {
  src: string;
  reloadKey: string;
  synced: boolean;
  externalUrl: string;
  /** Section open in the editor; outlined in the preview. */
  selectedSectionId?: string;
}

export function PreviewFrame({ src, reloadKey, synced, externalUrl, selectedSectionId }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [initialSrc] = useState(src);
  const [inspectMode, setInspectMode] = useState(false);
  const lastRef = useRef({ src, reloadKey });

  const clearSelectedSection = useCallback(() => {
    if (!searchParams.has('section')) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete('section');
    params.delete('sync');
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (synced && lastRef.current.reloadKey === reloadKey) {
      lastRef.current = { src, reloadKey };
      return;
    }
    if (lastRef.current.src !== src || lastRef.current.reloadKey !== reloadKey) {
      lastRef.current = { src, reloadKey };
      el.src = src;
    }
  }, [src, reloadKey, synced]);

  // The preview can leave edit mode itself (Escape key); keep the button in step.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== ref.current?.contentWindow) return;
      if (e.data?.type === 'trika:inspect-mode') {
        const enabled = Boolean(e.data.enabled);
        setInspectMode(enabled);
        if (!enabled) clearSelectedSection();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [clearSelectedSection]);

  function postInspect(enabled: boolean) {
    ref.current?.contentWindow?.postMessage(
      { type: 'trika:inspect-mode', enabled },
      window.location.origin,
    );
  }

  function postSelected() {
    ref.current?.contentWindow?.postMessage(
      { type: 'trika:highlight-section', sectionId: selectedSectionId ?? null },
      window.location.origin,
    );
  }

  // Keep the picked block outlined in the preview while its editor is open.
  useEffect(postSelected, [selectedSectionId]);

  function toggleInspect() {
    const next = !inspectMode;
    setInspectMode(next);
    postInspect(next);
    if (!next) clearSelectedSection();
  }

  return (
    <>
      <div className="st-builder__preview-bar">
        <div className="st-builder__preview-left">
          <span>Draft preview</span>
          <button
            type="button"
            className={`st-inspect-btn ${inspectMode ? 'is-active' : ''}`}
            onClick={toggleInspect}
            aria-pressed={inspectMode}
            title="Select content block in preview to edit (skips API/database sections)"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 4l7.07 17 2.51-7.39L21 11.07z" />
            </svg>
            <span>{inspectMode ? 'Editing content (click block)' : 'Edit content'}</span>
          </button>
        </div>
        <a href={externalUrl} target="_blank" rel="noreferrer">Open in new tab</a>
      </div>
      <iframe
        ref={ref}
        src={initialSrc}
        title="Draft preview"
        onLoad={() => {
          postInspect(inspectMode);
          postSelected();
        }}
      />
    </>
  );
}
