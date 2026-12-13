'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '@/lib/client/api';

interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}

/** Loads a staff list with loading / error / empty states and "Load more". */
export function useList<T>(path: string | null) {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');

  const load = useCallback(
    async (cursor?: string) => {
      if (!path) return;
      setState('loading');
      try {
        const sep = path.includes('?') ? '&' : '?';
        const page = await apiGet<Page<T>>(
          cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path,
        );
        setItems((old) => (cursor ? [...old, ...page.items] : page.items));
        setNext(page.nextCursor ?? null);
        setState('ready');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load.');
        setState('error');
      }
    },
    [path],
  );

  useEffect(() => {
    void load();
  }, [load]);

  return {
    items,
    state,
    error,
    reload: () => load(),
    more: next ? () => load(next) : null,
  };
}
