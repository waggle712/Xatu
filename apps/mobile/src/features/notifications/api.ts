import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationView } from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import { useFulfilmentEnabled } from '../fulfilment/api';

export const notificationKeys = { inbox: ['orders', 'notifications'] as const };

/** The inbox and push: for orders, and for shop chat before ordering opens. */
export function useNotificationsEnabled(): boolean {
  const orders = useFulfilmentEnabled();
  const chat = useServerFlag('shop_chat');
  return orders || chat;
}

export function useNotifications() {
  const enabled = useNotificationsEnabled();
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function notificationTarget(n: {
  template: string;
  orderId: string | null;
  productId?: string | null;
  requestId?: string | null;
  conversationId?: string | null;
}): string | null {
  // Push data comes from outside the app: only real ids ever become a route.
  const productId = n.productId && UUID.test(n.productId) ? n.productId : null;
  const orderId = n.orderId && UUID.test(n.orderId) ? n.orderId : null;
  const requestId = n.requestId && UUID.test(n.requestId) ? n.requestId : null;
  // Shop chat: the conversation when the push names one, else the inbox.
  if (n.template === 'shop_chat_message' || n.template === 'shop_chat_message_seller') {
    if (n.conversationId && UUID.test(n.conversationId)) return `/messages/${n.conversationId}`;
    return n.template === 'shop_chat_message_seller' ? '/messages?role=seller' : '/messages';
  }
  // What staff decided about the maker's shop.
  if (n.template === 'shop_changes_for_seller' || n.template === 'shop_refused_for_seller') {
    return '/shop/kyc';
  }
  if (/^shop_(open|verified|suspended|reinstated)_for_seller$/.test(n.template)) return '/shop';
  // Order Together (prompt 29).
  if (n.template === 'group_closed_for_seller') return '/shop/orders';
  if (n.template === 'group_closed_for_member' || n.template === 'group_cancelled_for_member') {
    return '/orders';
  }
  // Gifts (prompt 28): the sender's orders, the maker's orders.
  if (n.template === 'gift_claimed_for_buyer' || n.template === 'gift_unclaimed_for_buyer') {
    return '/orders';
  }
  if (n.template === 'gift_claimed_for_seller') return '/shop/orders';
  // Festival pre-order reminders (prompt 27): the buyer's orders, the maker's pre-orders.
  if (n.template === 'preorder_reminder') return '/orders';
  if (n.template === 'preorder_reminder_for_seller') return '/shop/preorders';
  if (requestId && n.template === 'custom_request_for_seller') return `/shop/request/${requestId}`;
  // Customise this product: the request itself; paid and started ones open the order below.
  if (requestId && n.template.startsWith('customise_')) {
    return n.template.endsWith('_for_seller')
      ? `/shop/customisation/${requestId}`
      : `/customisation/${requestId}`;
  }
  if (requestId && n.template.startsWith('custom_')) {
    return n.template.endsWith('_for_seller') ? '/shop/orders' : `/custom/${requestId}`;
  }
  if (n.template === 'weekly_digest') return '/discover';
  if (n.template === 'seller_batch_reminder_for_seller') return '/post-batch';
  if (n.template === 'seller_daily_summary_for_seller') return '/shop/orders';
  if (productId)
    return n.template.endsWith('_for_seller') ? `/shop/product/${productId}` : `/p/${productId}`;
  if (!orderId) return null;
  if (n.template === 'chat_message') return `/chat/${orderId}`;
  return n.template.endsWith('_for_seller') ? `/shop/order/${orderId}` : `/order/${orderId}`;
}
