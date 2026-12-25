import { useQuery } from '@tanstack/react-query';
import type { CollectionView } from '@xatu/shared';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { useServerFlag } from '../flags/api';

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
