import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { FestivalDetail, FestivalView, MyPreorderWindow, OpenPreorder } from '@xatu/shared';
import { apiRequest } from '../../lib/api';

/** Festival Pre-order Calendar (prompt 27). */
const keys = {
  list: ['festivals', 'list'] as const,
  one: (slug: string) => ['festivals', 'one', slug] as const,
  mine: ['festivals', 'mine'] as const,
};

export function useFestivals(enabled = true) {
  return useQuery({
    queryKey: keys.list,
    enabled,
    queryFn: () => apiRequest<FestivalView[]>('/festivals'),
    staleTime: 5 * 60_000,
  });
}

export function useFestival(slug: string) {
  return useQuery({
    queryKey: keys.one(slug),
    queryFn: () => apiRequest<FestivalDetail>(`/festivals/${slug}`),
  });
}

export function useMyPreorders(enabled = true) {
  return useQuery({
    queryKey: keys.mine,
    enabled,
    queryFn: () => apiRequest<MyPreorderWindow[]>('/seller/preorder-windows'),
  });
}

export function useOpenPreorder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: OpenPreorder; key: string }) =>
      apiRequest<MyPreorderWindow>('/seller/preorder-windows', {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': key },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['festivals'] }),
  });
}

export function useClosePreorder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (windowId: string) =>
      apiRequest<MyPreorderWindow>(`/seller/preorder-windows/${windowId}/close`, {
        method: 'POST',
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['festivals'] }),
  });
}

/** "2027-01-14" as a short local date ("14 Jan"). */
export function shortDate(ymd: string, language: string): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
  });
}
