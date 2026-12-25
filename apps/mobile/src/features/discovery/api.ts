import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  DEFAULT_RADIUS_KM,
  type DiscoverySort,
  type FeedPage,
  type HomePage,
  type MakersPage,
  type PopularSearches,
  type SearchPage,
} from '@xatu/shared';
import { apiRequest } from '../../lib/api';

export type Point = { lat: number; lng: number } | null;

/** Sort and filters. The server applies them, so they cover every page and not just what loaded. */
export interface Refine {
  sort?: DiscoverySort;
  /** Only where the page itself is not one category already. */
  category?: string;
  minPaise?: number;
  maxPaise?: number;
  inStock?: boolean;
  verified?: boolean;
  making?: 'ready' | 'to_order';
  personalised?: 'yes' | 'no';
  delivery?: 'pickup' | 'local_delivery';
  minRating?: number;
  radiusKm?: number;
}

const where = (point: Point) => (point ? `&lat=${point.lat}&lng=${point.lng}` : '');
const inCategory = (slug: string | null) => (slug ? `&category=${slug}` : '');
const after = (cursor: string | null) => (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
const SENT = [
  'sort',
  'minPaise',
  'maxPaise',
  'inStock',
  'verified',
  'making',
  'personalised',
  'delivery',
  'minRating',
  'radiusKm',
] as const;
export const refineQuery = (r: Refine) =>
  SENT.map((k) => (r[k] === undefined || r[k] === false ? '' : `&${k}=${r[k]}`)).join('');

/** The rows of Home. Persisted for offline use; never contains personal data. */
export function useHome(point: Point) {
  return useQuery({
    queryKey: ['home', point?.lat ?? null, point?.lng ?? null],
    queryFn: () => apiRequest<HomePage>(`/home?${where(point).slice(1)}`, { auth: false }),
    staleTime: 60_000,
  });
}

/** Products nearby. Persisted for offline use (query key root 'feed'); never personal data. */
export function useFeed(
  point: Point,
  category: string | null,
  refine: Refine = {},
  enabled = true,
) {
  const extra = refineQuery({ ...refine, radiusKm: refine.radiusKm ?? DEFAULT_RADIUS_KM });
  return useInfiniteQuery({
    queryKey: ['feed', point?.lat ?? null, point?.lng ?? null, category, extra],
    enabled,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiRequest<FeedPage>(
        `/feed?${`${where(point)}${inCategory(category)}${extra}${after(pageParam)}`.slice(1)}`,
        { auth: false },
      ),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
  });
}

/**
 * Search results. Not persisted. `submitted` marks a search the person really made (the search
 * key or a suggestion), not the look-ups while typing: only those count as popular.
 */
export function useSearch(
  q: string,
  point: Point,
  category: string | null = null,
  refine: Refine = {},
  submitted = false,
) {
  const extra = refineQuery(refine);
  return useInfiniteQuery({
    queryKey: ['search', q, point?.lat ?? null, point?.lng ?? null, category, extra, submitted],
    enabled: q.length > 0,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiRequest<SearchPage>(
        `/search?q=${encodeURIComponent(q)}${where(point)}${inCategory(category)}${extra}${submitted && !pageParam ? '&submitted=true' : ''}${after(pageParam)}`,
        { auth: false },
      ),
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 60_000,
  });
}

export interface MakersFilter {
  q?: string;
  category?: string;
  verified?: boolean;
  sort?: 'nearest' | 'featured';
}
/** Makers with something on sale nearby: by name, by category, or simply the nearest ones. */
export function useMakers(point: Point, filter: MakersFilter = {}, enabled = true) {
  const { q, category, verified, sort } = filter;
  const query = [
    where(point),
    q ? `&q=${encodeURIComponent(q)}` : '',
    inCategory(category ?? null),
    verified ? '&verified=true' : '',
    sort ? `&sort=${sort}` : '',
  ].join('');
  return useQuery({
    queryKey: ['makers', query],
    enabled,
    queryFn: async () =>
      (await apiRequest<MakersPage>(`/makers?${query.slice(1)}`, { auth: false })).items,
    staleTime: 60_000,
  });
}

/** What several different people searched for this week and found. Often nothing, early on. */
export function usePopularSearches() {
  return useQuery({
    queryKey: ['popular-searches'],
    queryFn: async () =>
      (await apiRequest<PopularSearches>('/search/popular', { auth: false })).terms,
    staleTime: 10 * 60_000,
  });
}
