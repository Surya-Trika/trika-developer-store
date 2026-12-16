'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const SPOTLIGHT_SELECTOR = [
  '.lp-card',
  '.lp-demo',
  '.lp-step',
  '.lp-auth__card',
  '.lp-showcase__frame',
  '.ts-glass',
  '.ts-card',
  '.ts-tile',
  '.ts-hero',
  '.ts-promo',
  '.st-panel',
  '.st-step',
  '.st-card',
].join(', ');

const TILT_SELECTOR = '.lp-card, .lp-demo, .ts-card, .ts-tile, .ts-bento__tile';

const REVEAL_SELECTOR = [
  '.lp-section',
  '.lp-card',
  '.lp-step',
  '.lp-demo',
  '.ts-card',
  '.ts-tile',
  '.ts-bento__tile',
  '.ts-feature',
  '.ts-stat',
  '.ts-review',
  '.ts-spotlight',
].join(', ');

export function UiEffects() {
  const pathname = usePathname();

  useEffect(() => {
    if (window.self !== window.top) {
      window.parent.postMessage(
        { type: 'trika:preview-route', pathname: window.location.pathname, search: window.location.search },
        window.location.origin,
      );
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const handlePointerMove = (e: PointerEvent) => {
      if (reduced) return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(SPOTLIGHT_SELECTOR);
      if (!target) return;

      const rect = target.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      target.style.setProperty('--mx', `${x}px`);
      target.style.setProperty('--my', `${y}px`);

      if (target.matches(TILT_SELECTOR)) {
        const rx = ((y / rect.height) - 0.5) * -5;
        const ry = ((x / rect.width) - 0.5) * 5;
        target.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
        target.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
      }
    };

    const handlePointerOut = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(TILT_SELECTOR);
      if (!target) return;
      const related = e.relatedTarget as Node | null;
      if (related && target.contains(related)) return;
      target.style.removeProperty('--rx');
      target.style.removeProperty('--ry');
    };

    const updateScroll = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      doc.style.setProperty('--scroll-progress', progress.toFixed(4));
      doc.classList.toggle('is-scrolled', window.scrollY > 12);
    };

    const handleSliderClick = (e: MouseEvent) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-slider-prev], [data-slider-next]');
      if (!btn) return;
      const section = btn.closest('.ts-section');
      const track = section?.querySelector<HTMLElement>('.ts-slider');
      if (!track) return;
      const step = Math.max(260, track.clientWidth * 0.8);
      const dir = btn.hasAttribute('data-slider-prev') ? -1 : 1;
      track.scrollBy({ left: dir * step, behavior: reduced ? 'auto' : 'smooth' });
    };

    document.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });
    document.addEventListener('click', handleSliderClick);
    window.addEventListener('scroll', updateScroll, { passive: true });
    updateScroll();

    let observer: IntersectionObserver | null = null;
    if (!reduced && 'IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-revealed');
              observer?.unobserve(entry.target);
            }
          }
        },
        { threshold: 0.01, rootMargin: '80px 0px 80px 0px' },
      );

      const bindReveal = () => {
        const vh = window.innerHeight || 800;
        document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el, idx) => {
          if (el.classList.contains('is-revealed')) return;
          const rect = el.getBoundingClientRect();
          if (rect.top < vh) {
            el.classList.add('is-revealed');
            return;
          }
          el.classList.add('reveal-ready');
          el.style.setProperty('--stagger', `${Math.min(idx % 6, 5) * 55}ms`);
          observer?.observe(el);
        });
      };

      bindReveal();
      const mo = new MutationObserver(bindReveal);
      mo.observe(document.body, { childList: true, subtree: true });

      return () => {
        document.removeEventListener('pointermove', handlePointerMove);
        document.removeEventListener('pointerout', handlePointerOut);
        document.removeEventListener('click', handleSliderClick);
        window.removeEventListener('scroll', updateScroll);
        observer?.disconnect();
        mo.disconnect();
      };
    }

    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerout', handlePointerOut);
      document.removeEventListener('click', handleSliderClick);
      window.removeEventListener('scroll', updateScroll);
    };
  }, [pathname]);

  return <div className="ts-scroll-bar" aria-hidden="true" />;
}
