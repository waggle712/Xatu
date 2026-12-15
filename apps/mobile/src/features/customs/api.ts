import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AcceptQuoteResult,
  CreateCustomRequest,
  CustomRequestView,
  MakerRequestView,
  ReportCustomRequest,
  SendQuote,
} from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';
import { orderKeys } from '../orders/api';

const keys = {
  mine: ['custom', 'mine'] as const,
  one: (id: string) => ['custom', 'one', id] as const,
  nearby: ['custom', 'nearby'] as const,
  nearbyOne: (id: string) => ['custom', 'nearby', id] as const,
};

export const newKey = () => uuidv4();

// ── Buyer ──

export function useMyRequests(enabled = true) {
  return useQuery({
    queryKey: keys.mine,
    enabled,
    queryFn: () => apiRequest<CustomRequestView[]>('/custom-requests'),
  });
}

export function useRequest(id: string) {
  return useQuery({
    queryKey: keys.one(id),
    queryFn: () => apiRequest<CustomRequestView>(`/custom-requests/${id}`),
    // Quotes arrive while the buyer waits.
    refetchInterval: 30_000,
  });
}

export function useCreateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: CreateCustomRequest; key: string }) =>
      apiRequest<CustomRequestView>('/custom-requests', {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': key },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.mine }),
  });
}

export function useCancelRequest(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<CustomRequestView>(`/custom-requests/${id}/cancel`, { method: 'POST' }),
    onSuccess: (r) => {
      qc.setQueryData(keys.one(id), r);
      void qc.invalidateQueries({ queryKey: keys.mine });
    },
  });
}

export function useAcceptQuote(requestId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ quoteId, key }: { quoteId: string; key: string }) =>
      apiRequest<AcceptQuoteResult>(`/custom-requests/${requestId}/quotes/${quoteId}/accept`, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['custom'] });
      void qc.invalidateQueries({ queryKey: orderKeys.cart });
    },
  });
}

// ── Maker ──

export function useNearbyRequests(enabled = true) {
  return useQuery({
    queryKey: keys.nearby,
    enabled,
    queryFn: () => apiRequest<MakerRequestView[]>('/seller/custom-requests'),
  });
}

export function useNearbyRequest(id: string) {
  return useQuery({
    queryKey: keys.nearbyOne(id),
    queryFn: () => apiRequest<MakerRequestView>(`/seller/custom-requests/${id}`),
  });
}

export function useSendQuote(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: SendQuote; key: string }) =>
      apiRequest<MakerRequestView>(`/seller/custom-requests/${id}/quotes`, {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': key },
      }),
    onSuccess: (r) => {
      qc.setQueryData(keys.nearbyOne(id), r);
      void qc.invalidateQueries({ queryKey: keys.nearby });
    },
  });
}

export function useReportRequest(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReportCustomRequest) =>
      apiRequest<void>(`/seller/custom-requests/${id}/report`, { method: 'POST', body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.nearby }),
  });
}

/** "2027-01-14" for a day n days from today (IST). */
export function dayFromToday(n: number): string {
  return new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
}
