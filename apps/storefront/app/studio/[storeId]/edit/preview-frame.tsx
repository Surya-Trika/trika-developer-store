'use client';

import { useEffect, useRef, useState } from 'react';

interface Props {
  src: string;
  reloadKey: string;
  synced: boolean;
}

export function PreviewFrame({ src, reloadKey, synced }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [initialSrc] = useState(src);
  const lastRef = useRef({ src, reloadKey });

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

  return <iframe ref={ref} src={initialSrc} title="Draft preview" />;
}
