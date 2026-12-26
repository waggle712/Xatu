import { formatPaise, type SellerOrderView } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { XImage } from '../../components/XImage';
import { useSession } from '../../store/session';
import { useSlotText } from '../fulfilment/parts';
import { OrderStatusPill } from '../orders/parts';
import { pieceCount, pieces } from '../orders/pieces';

/** "Mon, 4:30 pm": when the maker has to answer by. */
export function useReplyBy() {
  const lang = useSession((s) => s.language);
  return (respondBy: string | null | undefined) =>
    respondBy
      ? new Date(respondBy).toLocaleTimeString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
          weekday: 'short',
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'Asia/Kolkata',
        })
      : null;
}

/** One order for the maker: what to make, for when, and how long they have to answer. */
export function SellerOrderRow({ order }: { order: SellerOrderView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const slotText = useSlotText();
  const due = useReplyBy()(order.respondBy);
  const count = pieceCount(order.items);
  const when =
    order.fulfilmentMode === 'pickup' && order.pickupSlot
      ? slotText(order.pickupSlot)
      : t('checkout.modes.local_delivery');
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${order.code}, ${t('orders.items', { count })}, ${formatPaise(order.totalPaise)}, ${when}${due ? `, ${t('sellerOrders.replyBy', { time: due })}` : ''}`}
      onPress={() => router.push(`/shop/order/${order.id}` as never)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: theme.space[3],
        padding: theme.space[4],
        backgroundColor: pressed ? theme.colors.surface : theme.colors.surfaceRaised,
      })}
    >
      <View style={{ width: 64 }}>
        <XImage
          image={order.items[0]?.photo ?? null}
          aspectRatio={1}
          borderRadius={theme.radius.sm}
          accessibilityLabel=""
        />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600} numberOfLines={2}>
          {order.items
            .map((i) => `${pieces(i)} × ${lang === 'ta' ? i.titleTa || i.title : i.title}`)
            .join(', ')
            // "500 g" stays on one line.
            .replace(/(\d) (?=\p{L}+\))/gu, '$1\u00a0')}
        </Text>
        <Text variant="caption" color="inkMuted">
          {when}
        </Text>
        {due ? (
          <Text variant="caption" weight={600} color="critical">
            {t('sellerOrders.replyBy', { time: due })}
          </Text>
        ) : (
          <OrderStatusPill status={order.status} seller />
        )}
        <Text variant="caption" color="inkMuted">
          {order.code}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <Text variant="heading">{formatPaise(order.totalPaise)}</Text>
        <ChevronRight size={20} color={theme.colors.inkMuted} />
      </View>
    </Pressable>
  );
}
