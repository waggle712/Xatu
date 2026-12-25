import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  DEFAULT_RADIUS_KM,
  type DiscoverySort,
  type FeedPage,
  type HomePage,
  type SearchPage,
} from '@xatu/shared';
import { apiRequest } from '../../lib/api';

export type Point = { lat: number; lng: number } | null;

/** Sort and filters. The server applies them, so they cover every page and not just what loaded. */
export interface Refine {
  sort?: DiscoverySort;
  minPaise?: number;
  maxPaise?: number;
  inStock?: boolean;
  verified?: boolean;
}

const where = (point: Point) => (point ? `&lat=${point.lat}&lng=${point.lng}` : '');
const inCategory = (slug: string | null) => (slug ? `&category=${slug}` : '');
const after = (cursor: string | null) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
export const refineQuery = (r: Refine) =>
  (['sort', 'minPaise', 'maxPaise', 'inStock', 'verified'] as const)
    .map((k) => (r[k] === undefined || r[k] === false ? '' : `&${k}=${r[k]}`))
    .join('');

/** The rows of Home. Persisted for offline use; never contains personal data. */
export function useHome(point: Point) {
  return useQuery({
    queryKey: ['home', point?.lat ?? null, point?.lng ?? null],
    queryFn: () => apiRequest<HomePage>(`/home?${where(point).slice(1)}`, { auth: false }),
    staleTime: 60_000,
  });
}

/** Products nearby. Persisted for offline use (query key root 'feed'); never personal data. */
export function useFeed(point: Point, category: string | null, refine: Refine = {}) {
  const extra = refineQuery(refine);
  return useInfiniteQuery({
    queryKey: ['feed', point?.lat ?? null, point?.lng ?? null, category, extra],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiRequest<FeedPage>(
        `/feed?radiusKm=${DEFAULT_RADIUS_KM}${where(point)}${inCategory(category)}${extra}${after(pageParam)}`,
        { auth: false },
      ),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
  });
}

/** Search results. Not persisted. */
export function useSearch(
  q: string,
  point: Point,
  category: string | null = null,
  refine: Refine = {},
) {
  const extra = refineQuery(refine);
  return useInfiniteQuery({
    queryKey: ['search', q, point?.lat ?? null, point?.lng ?? null, category, extra],
    enabled: q.length > 0,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiRequest<SearchPage>(
        `/search?q=${encodeURIComponent(q)}${where(point)}${inCategory(category)}${extra}${after(pageParam)}`,
        { auth: false },
      ),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
  });
}
