import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateReel, ReelSellerView, ReelsConfig } from '@xatu/shared';
import { useRef } from 'react';
import { ApiRequestError, apiRequest, NetworkError } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';

export const reelKeys = {
  config: ['reels', 'config'] as const,
  mine: ['reels', 'mine'] as const,
};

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
