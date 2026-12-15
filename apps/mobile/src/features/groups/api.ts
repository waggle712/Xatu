import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateGroupOrder, GroupOrderView, SellerGroupOrderView } from '@xatu/shared';
import { create } from 'zustand';
import { apiRequest } from '../../lib/api';
import { newKey } from '../customs/api';

/** Order Together (prompt 29). */
const keys = {
  one: (token: string) => ['groups', 'one', token] as const,
  slots: (handle: string, closesAt: string) => ['groups', 'slots', handle, closesAt] as const,
  seller: (id: string) => ['groups', 'seller', id] as const,
};

/**
 * The group the person is shopping for right now (set on the group page, read by checkout).
 * Not persisted: a cold start goes back to ordinary checkout.
 */
type ActiveGroup = {
  id: string;
  token: string;
  title: string | null;
  shopHandle: string;
  shopName: string;
  slot: { start: string; end: string };
};
export const useActiveGroup = create<{
  group: ActiveGroup | null;
  set: (g: ActiveGroup | null) => void;
}>((set) => ({ group: null, set: (group) => set({ group }) }));

export function useGroup(token: string) {
  return useQuery({
    queryKey: keys.one(token),
    queryFn: () => apiRequest<GroupOrderView>(`/group-orders/${token}`),
    refetchInterval: 60_000,
  });
}

export function useGroupSlots(handle: string, closesAt: string | null) {
  return useQuery({
    queryKey: keys.slots(handle, closesAt ?? ''),
    enabled: !!closesAt,
    queryFn: () =>
      apiRequest<{ start: string; end: string }[]>(
        `/group-orders/slots?shop=${encodeURIComponent(handle)}&closesAt=${encodeURIComponent(closesAt!)}`,
      ),
  });
}

export function useCreateGroup() {
  return useMutation({
    mutationFn: ({ input, key }: { input: CreateGroupOrder; key: string }) =>
      apiRequest<GroupOrderView>('/group-orders', {
        method: 'POST',
        body: input,
        headers: { 'Idempotency-Key': key },
      }),
  });
}

export function useJoinGroup(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<GroupOrderView>(`/group-orders/${token}/join`, { method: 'POST' }),
    onSuccess: (g) => qc.setQueryData(keys.one(token), g),
  });
}

export function useCancelGroup(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiRequest<GroupOrderView>(`/group-orders/${token}/cancel`, {
        method: 'POST',
        headers: { 'Idempotency-Key': newKey() },
      }),
    onSuccess: (g) => {
      qc.setQueryData(keys.one(token), g);
      void qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useSellerGroup(id: string) {
  return useQuery({
    queryKey: keys.seller(id),
    queryFn: () => apiRequest<SellerGroupOrderView>(`/seller/group-orders/${id}`),
  });
}

export type GroupStep = 'accept' | 'preparing' | 'ready' | 'reject';

export function useSellerGroupAct(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ step, key }: { step: GroupStep; key: string }) =>
      apiRequest<SellerGroupOrderView>(`/seller/group-orders/${id}/${step}`, {
        method: 'POST',
        headers: { 'Idempotency-Key': key },
        ...(step === 'reject' ? { body: { reason: 'cannot_make_in_time' } } : {}),
      }),
    onSuccess: (g) => {
      qc.setQueryData(keys.seller(id), g);
      void qc.invalidateQueries({ queryKey: ['orders', 'seller'] });
    },
  });
}
