import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CollectionSellerView,
  CollectionView,
  CreateCollection,
  UpdateCollection,
} from '@xatu/shared';
import { useRef } from 'react';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';
import { useServerFlag } from '../flags/api';
import { keepsIdempotencyKey } from '../reels/api';

export const collectionKeys = {
  list: (by: string) => ['collections', 'list', by] as const,
  one: (id: string) => ['collections', 'one', id] as const,
  mine: ['collections', 'mine'] as const,
};

const retryUnless4xx = (count: number, err: unknown) =>
  !(err instanceof ApiRequestError && err.status < 500) && count < 2;

/** Photos with several products in them: all, one category's, or one shop's. */
export function useCollections(by: { category?: string; shop?: string } = {}) {
  const enabled = useServerFlag('collections');
  const query = new URLSearchParams(
    Object.entries(by).filter((e): e is [string, string] => !!e[1]),
  ).toString();
  return useQuery({
    queryKey: collectionKeys.list(query),
    enabled,
    queryFn: async () =>
      (
        await apiRequest<{ items: CollectionView[] }>(`/collections${query ? `?${query}` : ''}`, {
          auth: false,
        })
      ).items,
    staleTime: 5 * 60_000,
    retry: retryUnless4xx,
  });
}

export function useCollection(id: string) {
  return useQuery({
    queryKey: collectionKeys.one(id),
    queryFn: () => apiRequest<CollectionView>(`/collections/${id}`, { auth: false }),
    staleTime: 60_000,
    retry: retryUnless4xx,
  });
}

// ───────────────────────────── The maker's own ─────────────────────────────

export function useMyCollections(enabled = true) {
  return useQuery({
    queryKey: collectionKeys.mine,
    enabled,
    queryFn: async () =>
      (await apiRequest<{ items: CollectionSellerView[] }>('/seller/collections')).items,
    retry: retryUnless4xx,
  });
}

/** Posts a new photo, or saves changes to one (without `photoId`). Staff check both. */
export function useSaveCollection(id: string | null) {
  const qc = useQueryClient();
  const attempt = useRef<{ key: string; body: string } | null>(null);
  return useMutation({
    mutationFn: (input: UpdateCollection & { photoId?: string }) => {
      if (id) {
        return apiRequest<CollectionSellerView>(`/seller/collections/${id}`, {
          method: 'PUT',
          body: input satisfies UpdateCollection,
        });
      }
      const body = JSON.stringify(input);
      if (attempt.current?.body !== body) attempt.current = { key: uuidv4(), body };
      return apiRequest<CollectionSellerView>('/seller/collections', {
        method: 'POST',
        body: input as CreateCollection,
        headers: { 'Idempotency-Key': attempt.current.key },
      });
    },
    onSuccess: () => {
      attempt.current = null;
      // Also what buyers see: a changed photo is hidden until it is checked again.
      return qc.invalidateQueries({ queryKey: ['collections'] });
    },
    onError: (err) => {
      if (!keepsIdempotencyKey(err)) attempt.current = null;
    },
  });
}

export function useDeleteCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<void>(`/seller/collections/${id}`, { method: 'DELETE' }).catch((err) => {
        // Already gone is what was asked for.
        if (!(err instanceof ApiRequestError && err.status === 404)) throw err;
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['collections'] }),
  });
}
