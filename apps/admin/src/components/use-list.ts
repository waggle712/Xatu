'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '@/lib/client/api';

interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}
type State = 'loading' | 'ready' | 'error';
const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not load.');

/** Loads a staff list with loading / error / empty states and "Load more". */
export function useList<T>(path: string | null) {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<State>('loading');
  const [error, setError] = useState('');
  // Only the latest request may fill the list: a slow answer to an old search is dropped.
  const latest = useRef(0);

  const load = useCallback(
    async (cursor?: string, keep = false) => {
      if (!path) return;
      const mine = ++latest.current;
      setState('loading');
      if (!cursor && !keep) setItems([]);
      try {
        const sep = path.includes('?') ? '&' : '?';
        const page = await apiGet<Page<T>>(
          cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path,
        );
        if (mine !== latest.current) return;
        setItems((old) => (cursor ? [...old, ...page.items] : page.items));
        setNext(page.nextCursor ?? null);
        setState('ready');
      } catch (e) {
        if (mine !== latest.current) return;
        setError(message(e));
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
    /** Reads the list again, keeping the rows on screen until the new ones arrive. */
    reload: () => void load(undefined, true),
    more: next ? () => void load(next) : null,
  };
}

/** Loads one thing (a detail page or a summary). `null` waits. */
export function useData<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const mine = ++latest.current;
    setError('');
    try {
      const out = await apiGet<T>(path);
      if (mine === latest.current) setData(out);
    } catch (e) {
      if (mine === latest.current) setError(message(e));
    }
  }, [path]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);
  return { data, error, reload: () => void load() };
}
