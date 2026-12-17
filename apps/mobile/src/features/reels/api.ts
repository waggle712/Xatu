import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  CreateReel,
  ReelFeedPage,
  ReelSellerPage,
  ReelLikeState,
  ReelSellerView,
  ReelsConfig,
  ReelView,
  ReelViewInput,
  UpdateReel,
} from '@xatu/shared';
import { useRef } from 'react';
import { ApiRequestError, apiRequest, NetworkError } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';
import { useSession } from '../../store/session';
import type { Point } from '../discovery/api';

/**
 * Not under the persisted 'feed' root: the reels feed is personal (followed shops first), so it
 * stays in memory only.
 */
export const reelKeys = {
  config: ['reels', 'config'] as const,
  mine: ['reels', 'mine'] as const,
  feedAll: ['reels', 'feed'] as const,
  feed: (point: Point, signedIn: boolean) =>
    ['reels', 'feed', point?.lat ?? null, point?.lng ?? null, signedIn] as const,
  one: (id: string) => ['reels', 'one', id] as const,
};

/** The same radius as the home feed. */
const FEED_RADIUS_KM = 25;

/** A 4xx is a final answer (feature off, removed reel): don't ask again. */
const retryUnless4xx = (count: number, err: unknown) =>
  !(err instanceof ApiRequestError && err.status < 500) && count < 2;

function feedUrl(point: Point, cursor: string | null, deviceId: string | undefined): string {
  const q = new URLSearchParams({ radiusKm: String(FEED_RADIUS_KM) });
  if (point) {
    q.set('lat', String(point.lat));
    q.set('lng', String(point.lng));
  }
  if (cursor) q.set('cursor', cursor);
  if (deviceId) q.set('deviceId', deviceId);
  return `/reels/feed?${q.toString()}`;
}

/**
 * One page of the reels feed. A page link is good for a day: when it has expired (400
 * invalid_cursor) the feed starts again from the first page, and reelsFromPages drops the reels
 * already shown.
 */
export async function fetchFeedPage(
  point: Point,
  cursor: string | null,
  deviceId: string | undefined,
): Promise<ReelFeedPage> {
  try {
    return await apiRequest<ReelFeedPage>(feedUrl(point, cursor, deviceId));
  } catch (err) {
    if (cursor && err instanceof ApiRequestError && err.code === 'invalid_cursor') {
      return apiRequest<ReelFeedPage>(feedUrl(point, null, deviceId));
    }
    throw err;
  }
}

/** Every reel once, in feed order: counts shift between pages, so a reel can come back. */
export function reelsFromPages(pages: readonly ReelFeedPage[]): ReelView[] {
  const seen = new Set<string>();
  const out: ReelView[] = [];
  for (const page of pages) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

/**
 * How many of the last pages added no reel not already shown (after an expired cursor restarts
 * the feed, a whole page can be repeats). The feed fetches on by itself while this is small.
 */
export function trailingEmptyPages(pages: readonly ReelFeedPage[]): number {
  const seen = new Set<string>();
  let empty = 0;
  for (const page of pages) {
    let added = 0;
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      added++;
    }
    empty = added === 0 ? empty + 1 : 0;
  }
  return empty;
}

/**
 * The buyer's reels feed: followed shops' new reels first, then nearby. The device id goes along
 * signed in too, so reels watched before signing in stay watched. Waits for the device id.
 */
export function useReelsFeed(point: Point, deviceId: string | undefined, enabled = true) {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useInfiniteQuery({
    queryKey: reelKeys.feed(point, signedIn),
    enabled: enabled && deviceId !== undefined,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchFeedPage(point, pageParam, deviceId),
    getNextPageParam: (last) => last.next,
    staleTime: 5 * 60_000,
    retry: retryUnless4xx,
  });
}

/** One reel (a shared link). 404 reel_not_found when buyers can't see it any more. */
export function useReel(id: string, enabled = true) {
  return useQuery({
    queryKey: reelKeys.one(id),
    enabled,
    queryFn: () => apiRequest<ReelView>(`/reels/${id}`),
    retry: retryUnless4xx,
  });
}

/** Puts a reel's new like state into every cached feed page and the single-reel query. */
function patchReel(
  qc: ReturnType<typeof useQueryClient>,
  id: string,
  patch: (r: ReelView) => ReelView,
) {
  qc.setQueriesData<InfiniteData<ReelFeedPage>>({ queryKey: reelKeys.feedAll }, (data) =>
    data
      ? {
          ...data,
          pages: data.pages.map((p) => ({
            ...p,
            items: p.items.map((r) => (r.id === id ? patch(r) : r)),
          })),
        }
      : data,
  );
  qc.setQueryData<ReelView>(reelKeys.one(id), (r) => (r ? patch(r) : r));
}

/**
 * Like or unlike (signed in only). Optimistic; calls for one reel run one after another (scope),
 * and PUT/DELETE are safe to repeat, so fast taps end in the last state chosen.
 */
export function useReelLike(reelId: string) {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: `reel-like:${reelId}` },
    mutationFn: ({ on }: { on: boolean }) =>
      apiRequest<ReelLikeState>(`/reels/${reelId}/like`, { method: on ? 'PUT' : 'DELETE' }),
    onMutate: ({ on }) => {
      patchReel(qc, reelId, (r) =>
        r.liked === on ? r : { ...r, liked: on, likes: Math.max(0, r.likes + (on ? 1 : -1)) },
      );
    },
    onSuccess: (state) => patchReel(qc, reelId, (r) => ({ ...r, ...state })),
    onError: (_err, { on }) =>
      patchReel(qc, reelId, (r) =>
        r.liked !== on ? r : { ...r, liked: !on, likes: Math.max(0, r.likes + (on ? -1 : 1)) },
      ),
  });
}

/** "I watched this reel". Fire and forget: a lost view report is never worth an error. */
export async function postReelView(id: string, body: ReelViewInput): Promise<void> {
  await apiRequest<void>(`/reels/${id}/view`, { method: 'POST', body }).catch(() => undefined);
}

/** A tagged product was tapped. Fire and forget, sent before the product page opens. */
export async function postProductTap(
  reelId: string,
  productId: string,
  deviceId: string | undefined,
): Promise<void> {
  await apiRequest<void>(`/reels/${reelId}/product-tap`, {
    method: 'POST',
    body: { productId, ...(deviceId ? { deviceId } : {}) },
  }).catch(() => undefined);
}

/** Length, size, product and caption limits. 404 feature_off when reels are not open. */
export function useReelsConfig(enabled = true) {
  return useQuery({
    queryKey: reelKeys.config,
    enabled,
    queryFn: () => apiRequest<ReelsConfig>('/reels/config'),
    staleTime: 10 * 60_000,
    retry: (count, err) => !(err instanceof ApiRequestError && err.status < 500) && count < 2,
  });
}

/**
 * The API stores final 4xx answers per Idempotency-Key and replays them, and refuses the same key
 * with a different body. So a key is kept only where the server may not have answered yet (no
 * network, a 5xx, still in progress); any other answer (a 429 is not stored, but a new key does
 * no harm there) or a changed reel gets a new key.
 */
export function keepsIdempotencyKey(err: unknown): boolean {
  if (err instanceof NetworkError) return true;
  if (err instanceof ApiRequestError) {
    return err.status >= 500 || err.code === 'idempotency_in_progress';
  }
  return true;
}

export function useCreateReel() {
  const qc = useQueryClient();
  const attempt = useRef<{ key: string; body: string } | null>(null);
  return useMutation({
    mutationFn: (input: CreateReel) => {
      const body = JSON.stringify(input);
      if (attempt.current?.body !== body) attempt.current = { key: uuidv4(), body };
      return apiRequest<ReelSellerView>('/seller/reels', {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': attempt.current.key },
      });
    },
    onSuccess: () => {
      attempt.current = null;
      void qc.invalidateQueries({ queryKey: reelKeys.mine });
    },
    onError: (err) => {
      if (!keepsIdempotencyKey(err)) attempt.current = null;
    },
  });
}

/** The seller's own reels with stats, newest first, 20 a page (the cursor field is nextCursor). */
export function useMyReels(enabled = true) {
  const qc = useQueryClient();
  const query = useInfiniteQuery({
    queryKey: reelKeys.mine,
    enabled,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      apiRequest<ReelSellerPage>(
        pageParam ? `/seller/reels?cursor=${encodeURIComponent(pageParam)}` : '/seller/reels',
      ),
    getNextPageParam: (last) => last.nextCursor,
    retry: retryUnless4xx,
  });
  /** Forgets the loaded pages and their cursors (one may have expired) and loads page 1 again. */
  const restart = () => qc.resetQueries({ queryKey: reelKeys.mine });
  return { ...query, restart };
}

/** Puts the saved reel into the cached my-reels pages. */
export function useUpdateReel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & UpdateReel) =>
      apiRequest<ReelSellerView>(`/seller/reels/${id}`, { method: 'PATCH', body }),
    onSuccess: (saved) => {
      qc.setQueryData<InfiniteData<ReelSellerPage>>(reelKeys.mine, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((p) => ({
                ...p,
                items: p.items.map((r) => (r.id === saved.id ? saved : r)),
              })),
            }
          : data,
      );
    },
  });
}

/**
 * Delete is not optimistic: the row goes when the server says 204, so a failed delete never
 * leaves a reel that looks gone but is still up. A 404 means it is already gone: row removed too.
 */
export function useDeleteReel() {
  const qc = useQueryClient();
  const drop = (id: string) =>
    qc.setQueryData<InfiniteData<ReelSellerPage>>(reelKeys.mine, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((p) => ({ ...p, items: p.items.filter((r) => r.id !== id) })),
          }
        : data,
    );
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/seller/reels/${id}`, { method: 'DELETE' }),
    onSuccess: (_d, id) => drop(id),
    onError: (err, id) => {
      if (err instanceof ApiRequestError && err.code === 'reel_not_found') drop(id);
    },
  });
}
