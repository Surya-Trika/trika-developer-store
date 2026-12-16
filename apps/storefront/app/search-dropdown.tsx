'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';

interface SearchHit {
  id: string;
  slug: string;
  name: string;
  brand?: string;
  price: string;
  image?: string;
}

export function SearchDropdown() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SearchHit[]>([]);
  const [total, setTotal] = useState(0);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const form = document.querySelector<HTMLElement>('.ts-search');
    const input = form?.querySelector<HTMLInputElement>('input[name="q"]');
    if (!form || !input) return;

    input.setAttribute('autocomplete', 'off');

    const onInput = () => {
      setHost(form);
      const val = input.value.trim();
      setQuery(val);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (!val) {
        setItems([]);
        setTotal(0);
        setOpen(false);
        return;
      }
      setOpen(true);
      setLoading(true);
      timerRef.current = window.setTimeout(async () => {
        try {
          const res = await fetch(`/api/search?q=${encodeURIComponent(val)}`);
          if (!res.ok) throw new Error('Search failed');
          const data = (await res.json()) as { items: SearchHit[]; total: number };
          setItems(data.items ?? []);
          setTotal(data.total ?? 0);
        } catch {
          setItems([]);
          setTotal(0);
        } finally {
          setLoading(false);
        }
      }, 180);
    };

    const onFocus = () => {
      setHost(form);
      if (input.value.trim()) setOpen(true);
    };

    const onDocClick = (e: MouseEvent) => {
      if (!form.contains(e.target as Node)) setOpen(false);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    input.addEventListener('input', onInput);
    input.addEventListener('focus', onFocus);
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      input.removeEventListener('input', onInput);
      input.removeEventListener('focus', onFocus);
      document.removeEventListener('click', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  if (!host || !open || !query) return null;

  return createPortal(
    <div className="ts-search__dropdown" role="listbox" aria-label="Search suggestions">
      {loading ? (
        <p className="ts-search__status">Searching…</p>
      ) : items.length === 0 ? (
        <p className="ts-search__status">No products found for “{query}”</p>
      ) : (
        <>
          <ul className="ts-search__list">
            {items.map((item) => (
              <li key={item.id}>
                <Link href={`/p/${item.slug}`} className="ts-search__item" onClick={() => setOpen(false)}>
                  {item.image ? (
                    <img src={item.image} alt={item.name} />
                  ) : (
                    <span className="ts-search__thumb" aria-hidden="true" />
                  )}
                  <span className="ts-search__meta">
                    <strong>{item.name}</strong>
                    <small>{item.brand ? `${item.brand} · ` : ''}{item.price}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href={`/search?q=${encodeURIComponent(query)}`} className="ts-search__all" onClick={() => setOpen(false)}>
            View all {total} results →
          </Link>
        </>
      )}
    </div>,
    host,
  );
}
