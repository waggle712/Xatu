import { useQueries, useQuery } from '@tanstack/react-query';
import { fromPrice, type PublicProduct } from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { fileStorage, queryClient } from '../../lib/queryClient';
import type { TileProduct } from './ProductTile';

const KEY = 'recently-viewed';
const MAX = 12;
const SHOWN = 8;
const listKey = ['recently-viewed'] as const;

/** Which products were opened, newest first. Only ids, only on this phone, gone at sign-out. */
async function read(): Promise<string[]> {
  try {
    const list: unknown = JSON.parse((await fileStorage.getItem(KEY)) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function rememberViewed(id: string): Promise<void> {
  const next = [id, ...(await read()).filter((x) => x !== id)].slice(0, MAX);
  await fileStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
  queryClient.setQueryData(listKey, next);
}

const toTile = (p: PublicProduct): TileProduct => ({
  id: p.id,
  title: p.title,
  titleTa: p.titleTa,
  fromPricePaise: fromPrice(p.variants),
  hasOptions: p.variants.length > 1,
  inStock: p.madeToOrder || p.variants.some((v) => v.stock > 0),
  madeToOrder: p.madeToOrder,
  leadTimeDays: p.leadTimeDays,
  photo: p.photos[0] ?? null,
  maker: p.maker,
});

/**
 * The products opened lately, with today's price and stock: each is asked for again, and one that
 * is no longer on sale simply drops out. `except` leaves out the page that is open.
 */
export function useRecentlyViewed(except?: string): TileProduct[] {
  const ids = useQuery({ queryKey: listKey, queryFn: read, staleTime: Number.POSITIVE_INFINITY });
  const wanted = (ids.data ?? []).filter((id) => id !== except).slice(0, SHOWN);
  return useQueries({
    queries: wanted.map((id) => ({
      queryKey: ['catalog', 'public', id],
      queryFn: () => apiRequest<PublicProduct>(`/products/${id}`, { auth: false }),
      staleTime: 5 * 60_000,
      retry: false,
    })),
    combine: (all) => all.flatMap((q) => (q.data ? [toTile(q.data)] : [])),
  });
}
