import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DisputeView,
  GrievanceOfficer,
  GrievanceView,
  KycView,
  RatingSummary,
  ReviewView,
} from '@xatu/shared';
import { useRef } from 'react';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';
import { useSession } from '../../store/session';

export interface ReviewPage {
  summary: RatingSummary;
  items: ReviewView[];
  nextCursor: string | null;
}

export const trustKeys = {
  kyc: ['trust', 'kyc'] as const,
  dispute: (orderId: string) => ['trust', 'dispute', orderId] as const,
  productReviews: (id: string) => ['trust', 'reviews', 'product', id] as const,
  shopReviews: (handle: string) => ['trust', 'reviews', 'shop', handle] as const,
  myReviews: (items: string[]) => ['trust', 'reviews', 'mine', ...items] as const,
  officer: ['trust', 'officer'] as const,
  grievances: ['trust', 'grievances'] as const,
};

/**
 * A money-adjacent action with one Idempotency-Key per attempt: a network retry reuses it, a new
 * attempt after a real answer gets a new one (same rule as placing an order).
 */
function useKeyedMutation<V, R>(
  path: (v: V) => string,
  body: (v: V) => unknown,
  done?: (r: R, v: V) => void,
) {
  const key = useRef(uuidv4());
  return useMutation({
    mutationFn: (v: V) =>
      apiRequest<R>(path(v), {
        method: 'POST',
        body: body(v),
        headers: { 'Idempotency-Key': key.current },
      }),
    onSuccess: (r, v) => {
      key.current = uuidv4();
      done?.(r, v);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code !== 'idempotency_in_progress') {
        key.current = uuidv4();
      }
    },
  });
}

// ── KYC (maker) ──

export function useKyc() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: trustKeys.kyc,
    enabled: signedIn,
    queryFn: () => apiRequest<KycView>('/seller/kyc'),
  });
}

export function useSubmitKyc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      legalName: string;
      pan: string;
      bankAccountNumber: string;
      ifsc: string;
      fssaiNumber?: string;
      fssaiValidUntil?: string;
    }) => apiRequest<KycView>('/seller/kyc', { method: 'PUT', body }),
    onSuccess: (kyc) => qc.setQueryData(trustKeys.kyc, kyc),
  });
}

// ── Reviews ──

export function useProductReviews(productId: string) {
  return useQuery({
    queryKey: trustKeys.productReviews(productId),
    queryFn: () => apiRequest<ReviewPage>(`/products/${productId}/reviews`),
  });
}

export function useShopReviews(handle: string) {
  return useQuery({
    queryKey: trustKeys.shopReviews(handle),
    queryFn: () => apiRequest<ReviewPage>(`/shops/${handle}/reviews`),
  });
}

export function useMyReviews(orderItemIds: string[]) {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: trustKeys.myReviews(orderItemIds),
    enabled: signedIn && orderItemIds.length > 0,
    queryFn: () =>
      apiRequest<{ items: ReviewView[] }>(`/me/reviews?items=${orderItemIds.join(',')}`),
  });
}

export function useCreateReview() {
  const qc = useQueryClient();
  return useKeyedMutation<
    { orderItemId: string; rating: number; body?: string; photoMediaIds: string[] },
    ReviewView
  >(
    () => '/reviews',
    (v) => v,
    () => void qc.invalidateQueries({ queryKey: ['trust', 'reviews'] }),
  );
}

export function useReplyReview() {
  const qc = useQueryClient();
  return useKeyedMutation<{ reviewId: string; body: string }, ReviewView>(
    (v) => `/reviews/${v.reviewId}/reply`,
    (v) => ({ body: v.body }),
    () => void qc.invalidateQueries({ queryKey: ['trust', 'reviews'] }),
  );
}

// ── Disputes ──

export function useDispute(orderId: string, enabled = true) {
  return useQuery({
    queryKey: trustKeys.dispute(orderId),
    enabled,
    retry: false,
    queryFn: async () => {
      try {
        return await apiRequest<DisputeView>(`/orders/${orderId}/dispute`);
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 404) return null;
        throw err;
      }
    },
  });
}

function useDisputeAction<V>(orderId: string, action: string, body: (v: V) => unknown) {
  const qc = useQueryClient();
  return useKeyedMutation<V, DisputeView>(
    () => `/orders/${orderId}/dispute${action}`,
    body,
    (d) => {
      qc.setQueryData(trustKeys.dispute(orderId), d);
      void qc.invalidateQueries({ queryKey: ['orders'] });
      void qc.invalidateQueries({ queryKey: ['seller'] });
    },
  );
}

export const useOpenDispute = (orderId: string) =>
  useDisputeAction<{ reason: string; description: string; evidenceMediaIds: string[] }>(
    orderId,
    '',
    (v) => v,
  );
export const useRespondDispute = (orderId: string) =>
  useDisputeAction<{ response: string; evidenceMediaIds: string[] }>(orderId, '/respond', (v) => v);
export const useWithdrawDispute = (orderId: string) =>
  useDisputeAction<void>(orderId, '/withdraw', () => ({}));

// ── Grievances ──

export function useGrievanceOfficer() {
  return useQuery({
    queryKey: trustKeys.officer,
    staleTime: 3600_000,
    queryFn: () => apiRequest<GrievanceOfficer>('/grievance-officer'),
  });
}

export function useMyGrievances() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: trustKeys.grievances,
    enabled: signedIn,
    queryFn: () => apiRequest<{ items: GrievanceView[] }>('/me/grievances'),
  });
}

export function useCreateGrievance() {
  const qc = useQueryClient();
  return useKeyedMutation<
    { category: string; description: string; orderId?: string },
    GrievanceView
  >(
    () => '/grievances',
    (v) => v,
    () => void qc.invalidateQueries({ queryKey: trustKeys.grievances }),
  );
}
