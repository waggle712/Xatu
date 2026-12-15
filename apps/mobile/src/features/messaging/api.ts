import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatMessage } from '@xatu/shared';
import { apiRequest } from '../../lib/api';

export interface ChatPage {
  items: ChatMessage[];
  open: boolean;
  /** Which side the reader is on. */
  me: 'buyer' | 'seller';
  code: string;
}

export const chatKeys = { one: (orderId: string) => ['orders', 'chat', orderId] as const };

/** Order chat. Polled while open (push tells the other person; this screen refreshes itself). */
export function useChat(orderId: string) {
  return useQuery({
    queryKey: chatKeys.one(orderId),
    queryFn: () => apiRequest<ChatPage>(`/orders/${orderId}/messages`),
    refetchInterval: 10_000,
  });
}

export function useSendMessage(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      apiRequest<ChatMessage>(`/orders/${orderId}/messages`, { method: 'POST', body: { body } }),
    onSuccess: (m) =>
      qc.setQueryData<ChatPage>(chatKeys.one(orderId), (old) =>
        old ? { ...old, items: [...old.items.filter((x) => x.id !== m.id), m] } : old,
      ),
  });
}
