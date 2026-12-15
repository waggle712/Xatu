import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  formatPaise,
  type OrderAgainItem,
  type ReorderChange,
  type ReorderResult,
} from '@xatu/shared';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { apiRequest } from '../../lib/api';
import { track } from '../../lib/analytics';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { orderKeys, useCheckoutEnabled } from './api';

export function useOrderAgain() {
  const enabled = useCheckoutEnabled();
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: ['orders', 'again'],
    enabled: enabled && signedIn,
    queryFn: () => apiRequest<OrderAgainItem[]>('/me/order-again'),
    staleTime: 5 * 60_000,
  });
}

/** One tap: the past order goes back in the bag at today's prices; changes are shown, then checkout. */
export function useReorder(source: 'home' | 'orders') {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest<ReorderResult>(`/orders/${orderId}/reorder`, { method: 'POST' }),
    onSuccess: (r) => {
      qc.setQueryData(orderKeys.cart, r.cart);
      if (r.cart.lines.length === 0) {
        Alert.alert(t('reorder.nothingTitle'), describe(r.changes, t));
        return;
      }
      if (r.changes.length === 0) {
        router.push('/checkout');
        return;
      }
      Alert.alert(t('reorder.changedTitle'), describe(r.changes, t), [
        { text: t('reorder.viewBag'), onPress: () => router.push('/bag') },
        { text: t('reorder.checkout'), style: 'default', onPress: () => router.push('/checkout') },
      ]);
    },
    onError: (err) => Alert.alert(t('reorder.failed'), errorMessage(err, t)),
  });
  return {
    run: (orderId: string) => {
      track('reorder_tapped', { order_id: orderId, source });
      m.mutate(orderId);
    },
    pending: m.isPending,
  };
}

/** One line per change, e.g. "Ragi cookies: ₹450 → ₹500". */
export function describe(changes: ReorderChange[], t: TFunction): string {
  return changes
    .map((c) => {
      switch (c.kind) {
        case 'price_up':
        case 'price_down':
          return t('reorder.price', {
            title: c.title,
            old: formatPaise(c.oldUnitPricePaise),
            now: formatPaise(c.newUnitPricePaise ?? 0),
          });
        case 'not_enough_stock':
          return t('reorder.stock', {
            title: c.title,
            count: c.available ?? 0,
            wanted: c.requested,
          });
        default:
          return t('reorder.gone', { title: c.title });
      }
    })
    .join('\n');
}
