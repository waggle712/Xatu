import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SellerOrderView } from '@xatu/shared';
import { useRef } from 'react';
import { useFeatureFlag } from '../../lib/analytics';
import { ApiRequestError, apiRequest } from '../../lib/api';
import { uuidv4 } from '../../lib/uuid';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import { useCheckoutEnabled } from '../orders/api';
import { shopKeys } from '../shop/api';

export type SellerInboxFilter = 'new' | 'active' | 'done';

/** Signed-in only, never persisted; cleared on sign-out with the rest of 'orders'. */
export const sellerOrderKeys = {
  all: ['orders', 'seller'] as const,
  list: (f: SellerInboxFilter) => ['orders', 'seller', 'list', f] as const,
  one: (id: string) => ['orders', 'seller', 'one', id] as const,
};

/** The maker's order list, order chat and earnings: opened together with ordering. */
export function useFulfilmentEnabled(): boolean {
  const fulfilment = useFeatureFlag('fulfilment');
  const online = useServerFlag('online_orders');
  return useCheckoutEnabled() && (fulfilment || online);
}

export function useSellerOrders(filter: SellerInboxFilter) {
  const enabled = useFulfilmentEnabled();
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: sellerOrderKeys.list(filter),
    enabled: enabled && signedIn,
    queryFn: async () =>
      (await apiRequest<{ items: SellerOrderView[] }>(`/seller/orders?filter=${filter}`)).items,
    // New orders must be seen quickly even when push can't reach the phone.
    refetchInterval: filter === 'new' ? 30_000 : 60_000,
  });
}

export function useSellerOrder(id: string) {
  return useQuery({
    queryKey: sellerOrderKeys.one(id),
    queryFn: () => apiRequest<SellerOrderView>(`/seller/orders/${id}`),
    refetchInterval: (q) => (q.state.data?.status === 'placed' ? 30_000 : false),
  });
}

export type SellerAction =
  | { action: 'accept' }
  | { action: 'preparing' }
  | { action: 'ready' }
  | { action: 'reject'; reason: 'out_of_stock' | 'cannot_make_in_time' | 'shop_closed' | 'other' }
  | { action: 'complete'; code: string }
  | {
      action: 'cancel';
      reason: 'out_of_stock' | 'cannot_make_in_time' | 'shop_closed' | 'damaged' | 'other';
    };

/**
 * One Idempotency-Key per attempt: a network retry reuses it, and any final answer from the
 * server (done, or refused like a wrong code) starts a new key, so the next code typed is a new
 * request and never a replay of the last one.
 */
export function useSellerAction(id: string) {
  const qc = useQueryClient();
  const key = useRef(uuidv4());
  return useMutation({
    mutationFn: (a: SellerAction) => {
      const body =
        a.action === 'reject' || a.action === 'cancel'
          ? { reason: a.reason }
          : a.action === 'complete'
            ? { code: a.code }
            : {};
      return apiRequest<SellerOrderView>(`/seller/orders/${id}/${a.action}`, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': key.current },
      });
    },
    onSuccess: (order) => {
      key.current = uuidv4();
      qc.setQueryData(sellerOrderKeys.one(id), order);
      void qc.invalidateQueries({ queryKey: ['orders', 'seller', 'list'] });
      // A finished or cancelled order changes what the dashboard says is to be paid.
      void qc.invalidateQueries({ queryKey: shopKeys.earnings });
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.code !== 'idempotency_in_progress') {
        key.current = uuidv4();
        void qc.invalidateQueries({ queryKey: sellerOrderKeys.one(id) });
      }
    },
  });
}

/** Tries left after a wrong code, from the error details. */
export function attemptsLeft(err: unknown): number | null {
  if (!(err instanceof ApiRequestError) || err.code !== 'pickup_code_wrong') return null;
  const left = (err.details as { attemptsLeft?: number } | undefined)?.attemptsLeft;
  return typeof left === 'number' ? left : null;
}
