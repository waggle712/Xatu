import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FRESH_REFRESH_SECONDS, type FreshRail, type MyBatch, type PostBatch } from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';
import type { Point } from '../discovery/api';

/** Today's batches near the buyer; refreshed every 30 s while `live` (the rail is on screen). */
export function useFreshRail(point: Point, enabled: boolean, live: boolean) {
  return useQuery({
    queryKey: ['fresh', point?.lat ?? null, point?.lng ?? null],
    enabled: enabled && !!point,
    queryFn: () =>
      apiRequest<FreshRail>(`/fresh?lat=${point!.lat}&lng=${point!.lng}`, { auth: false }),
    refetchInterval: live ? FRESH_REFRESH_SECONDS * 1000 : false,
    staleTime: 15_000,
  });
}

export function useMyBatches(enabled: boolean) {
  return useQuery({
    queryKey: ['fresh', 'mine'],
    enabled,
    queryFn: () => apiRequest<MyBatch[]>('/seller/batches'),
  });
}

export function usePostBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: PostBatch; key: string }) =>
      apiRequest<MyBatch>('/seller/batches', {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': key },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fresh'] }),
  });
}

export function useCloseBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<MyBatch>(`/seller/batches/${id}/close`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fresh'] }),
  });
}

export const newBatchKey = () => uuidv4();
