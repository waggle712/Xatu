'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '@/lib/client/api';
import { onLive } from '@/lib/client/live';

interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}
type State = 'loading' | 'ready' | 'error';
const message = (e: unknown) => (e instanceof Error ? e.message : 'Could not load.');
/** The team's pages refresh by themselves when something changes. */
const isLive = (path: string | null) => !!path?.startsWith('people/');

/** Loads a staff list with loading / error / empty states and "Load more". */
export function useList<T>(path: string | null) {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<State>('loading');
  const [error, setError] = useState('');
  // Only the latest request may fill the list: a slow answer to an old search is dropped.
  const latest = useRef(0);
  const paged = useRef(false);

  const load = useCallback(
    async (cursor?: string, keep = false, background = false) => {
      if (!path) return;
      const mine = ++latest.current;
      if (!background) setState('loading');
      if (!cursor && !keep) setItems([]);
      try {
        const sep = path.includes('?') ? '&' : '?';
        const page = await apiGet<Page<T>>(
          cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path,
          { background },
        );
        if (mine !== latest.current) return;
        paged.current = !!cursor;
        setItems((old) => (cursor ? [...old, ...page.items] : page.items));
        setNext(page.nextCursor ?? null);
        setState('ready');
      } catch (e) {
        if (mine !== latest.current || background) return;
        setError(message(e));
        setState('error');
      }
    },
    [path],
  );

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (!isLive(path)) return;
    // Someone who has scrolled further keeps their place.
    return onLive(() => void (!paged.current && load(undefined, true, true)));
  }, [path, load]);

  return {
    items,
    state,
    error,
    /** Reads the list again, keeping the rows on screen until the new ones arrive. */
    reload: () => void load(undefined, true),
    more: next ? () => void load(next) : null,
  };
}

/**
 * Loads one thing (a detail page or a summary). `null` waits. `live: false` for pages whose every
 * opening is recorded, so a refresh doesn't count as one.
 */
export function useData<T>(path: string | null, opts: { live?: boolean } = {}) {
  const live = opts.live ?? isLive(path);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const load = useCallback(
    async (background = false) => {
      if (!path) return;
      const mine = ++latest.current;
      if (!background) setError('');
      try {
        const out = await apiGet<T>(path, { background });
        if (mine === latest.current) setData(out);
      } catch (e) {
        if (mine === latest.current && !background) setError(message(e));
      }
    },
    [path],
  );
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);
  useEffect(() => (live ? onLive(() => void load(true)) : undefined), [live, load]);
  return { data, error, reload: () => void load() };
}
