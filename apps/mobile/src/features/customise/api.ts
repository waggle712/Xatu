import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AcceptCustomisationResult,
  CreateCustomisation,
  CustomisationAccept,
  CustomisationOffer,
  CustomisationView,
  CustomiseSettings,
  SellerProduct,
} from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { useApplyProduct } from '../catalog/api';
import { orderKeys } from '../orders/api';

/** The same request as the buyer (`/customisations`) or the maker (`/seller/customisations`) sees it. */
export type Side = 'buyer' | 'maker';
const base = (side: Side) => (side === 'maker' ? '/seller/customisations' : '/customisations');
const keys = {
  all: ['customise'] as const,
  list: (side: Side) => ['customise', side, 'list'] as const,
  one: (side: Side, id: string) => ['customise', side, 'one', id] as const,
};

export function useCustomisations(side: Side, enabled = true) {
  return useQuery({
    queryKey: keys.list(side),
    enabled,
    queryFn: () => apiRequest<CustomisationView[]>(base(side)),
  });
}

export function useCustomisation(side: Side, id: string) {
  return useQuery({
    queryKey: keys.one(side, id),
    queryFn: () => apiRequest<CustomisationView>(`${base(side)}/${id}`),
    // The other side may answer while this is open.
    refetchInterval: 30_000,
  });
}

/** A step on one request. The answer replaces what is on screen; an error reloads it. */
function useStep<T>(side: Side, id: string, path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, key }: { body?: T; key?: string }) =>
      apiRequest<CustomisationView>(`${base(side)}/${id}/${path}`, {
        method: 'POST',
        ...(body === undefined ? {} : { body }),
        ...(key ? { headers: { 'Idempotency-Key': key } } : {}),
      }),
    onSuccess: (r) => {
      qc.setQueryData(keys.one(side, id), r);
      void qc.invalidateQueries({ queryKey: keys.list(side) });
    },
    onError: () => void qc.invalidateQueries({ queryKey: keys.one(side, id) }),
  });
}

// ── Buyer ──

export function useCreateCustomisation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: CreateCustomisation; key: string }) =>
      apiRequest<CustomisationView>('/customisations', {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': key },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.list('buyer') }),
  });
}
export const useReply = (id: string) => useStep<{ body: string }>('buyer', id, 'reply');
export const useCancelCustomisation = (id: string) => useStep<never>('buyer', id, 'cancel');

export function useAcceptOffer(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ offer, key }: { offer: CustomisationAccept; key: string }) =>
      apiRequest<AcceptCustomisationResult>(`/customisations/${id}/accept`, {
        method: 'POST',
        body: offer,
        headers: { 'Idempotency-Key': key },
      }),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: keys.all });
      void qc.invalidateQueries({ queryKey: orderKeys.cart });
    },
  });
}

// ── Maker ──

export const useOffer = (id: string) => useStep<CustomisationOffer>('maker', id, 'offer');
export const useAsk = (id: string) => useStep<{ body: string }>('maker', id, 'question');
export const useDecline = (id: string) => useStep<{ reason: string }>('maker', id, 'decline');

export function useSaveCustomise(productId: string) {
  const apply = useApplyProduct();
  return useMutation({
    mutationFn: (settings: CustomiseSettings) =>
      apiRequest<SellerProduct>(`/seller/products/${productId}/customise`, {
        method: 'PUT',
        body: settings,
      }),
    onSuccess: apply,
  });
}
