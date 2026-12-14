import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationView } from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { useSession } from '../../store/session';
import { useFulfilmentEnabled } from '../fulfilment/api';

export const notificationKeys = { inbox: ['orders', 'notifications'] as const };

export function useNotifications() {
  const enabled = useFulfilmentEnabled();
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: notificationKeys.inbox,
    enabled: enabled && signedIn,
    queryFn: () => apiRequest<{ items: NotificationView[]; unread: number }>('/me/notifications'),
    refetchInterval: 60_000,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | 'all') =>
      apiRequest<void>(
        id === 'all' ? '/me/notifications/read-all' : `/me/notifications/${id}/read`,
        {
          method: 'POST',
        },
      ),
    onSettled: () => qc.invalidateQueries({ queryKey: notificationKeys.inbox }),
  });
}

/** Where a notification opens: the maker's order screen, or the buyer's. */
export function notificationTarget(n: {
  template: string;
  orderId: string | null;
  productId?: string | null;
}): string | null {
  if (n.productId) return `/p/${n.productId}`;
  if (!n.orderId) return null;
  if (n.template === 'chat_message') return `/chat/${n.orderId}`;
  return n.template.endsWith('_for_seller') ? `/shop/order/${n.orderId}` : `/order/${n.orderId}`;
}
