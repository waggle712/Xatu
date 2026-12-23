import { formatPaise, type SellerOrderView } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { useAudioPlayer } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import chime from '../../assets/sounds/new-order.wav';
import { BackButton } from '../../src/components/BackButton';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../src/components/States';
import {
  type SellerInboxFilter,
  useFulfilmentEnabled,
  useSellerOrders,
} from '../../src/features/fulfilment/api';
import { useSlotText } from '../../src/features/fulfilment/parts';
import { registerForPush } from '../../src/features/notifications/push';
import { OrderStatusPill } from '../../src/features/orders/parts';
import { pieceCount, pieces } from '../../src/features/orders/pieces';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';

const FILTERS: SellerInboxFilter[] = ['new', 'active', 'done'];

/**
 * The maker's orders: new (accept or reject by the deadline), active, done. Paid orders only.
 * Refreshes every 30 seconds; a chime plays (and a screen-reader announcement is made) when a
 * new order arrives while this screen is open, so it isn't missed when push can't reach the phone.
 */
export default function SellerOrdersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useFulfilmentEnabled();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [filter, setFilter] = useState<SellerInboxFilter>(FILTERS.find((f) => f === tab) ?? 'new');
  const list = useSellerOrders(filter);
  const pull = useRefreshByUser(list.refetch);
  const fresh = useSellerOrders('new');
  const player = useAudioPlayer(chime);

  // The maker's order list is the moment alerts make sense: ask for notifications here.
  useEffect(() => {
    if (enabled) void registerForPush(true);
  }, [enabled]);

  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!fresh.data) return;
    const ids = new Set(fresh.data.map((o) => o.id));
    if (seen.current && [...ids].some((id) => !seen.current!.has(id))) {
      player.seekTo(0);
      player.play();
      AccessibilityInfo.announceForAccessibility(t('sellerOrders.newArrived'));
    }
    seen.current = ids;
  }, [fresh.data, player, t]);

  if (!enabled) {
    return (
      <SafeAreaView style={{ flex: 1, padding: theme.space[4] }}>
        <BackButton />
        <EmptyState title={t('sellerOrders.title')} body={t('sellerOrders.none.new')} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <BackButton />
        <Text variant="title" accessibilityRole="header">
          {t('sellerOrders.title')}
        </Text>
        <OfflineBanner />
        <View
          accessibilityRole="tablist"
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
        >
          {FILTERS.map((f) => {
            const selected = f === filter;
            const count = f === 'new' ? (fresh.data?.length ?? 0) : 0;
            return (
              <Pressable
                key={f}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => setFilter(f)}
                style={{
                  minHeight: 48,
                  paddingHorizontal: theme.space[4],
                  justifyContent: 'center',
                  borderRadius: theme.radius.pill,
                  borderWidth: 1,
                  borderColor: selected ? theme.colors.brandFill : theme.colors.line,
                  backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
                }}
              >
                <Text variant="label">
                  {count > 0
                    ? t('sellerOrders.tabWithCount', { tab: t(`sellerOrders.tabs.${f}`), count })
                    : t(`sellerOrders.tabs.${f}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {list.isPending ? (
          <LoadingState />
        ) : list.isError ? (
          <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
        ) : list.data.length === 0 ? (
          <EmptyState title={t('sellerOrders.noneTitle')} body={t(`sellerOrders.none.${filter}`)} />
        ) : (
          list.data.map((o) => <SellerOrderRow key={o.id} order={o} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SellerOrderRow({ order }: { order: SellerOrderView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const slotText = useSlotText();
  const count = pieceCount(order.items);
  const due = order.respondBy
    ? new Date(order.respondBy).toLocaleTimeString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    : null;
  const when =
    order.fulfilmentMode === 'pickup' && order.pickupSlot
      ? slotText(order.pickupSlot)
      : t('checkout.modes.local_delivery');
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${order.code}, ${t('orders.items', { count })}, ${formatPaise(order.totalPaise)}, ${when}${due ? `, ${t('sellerOrders.replyBy', { time: due })}` : ''}`}
      onPress={() => router.push(`/shop/order/${order.id}` as never)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        borderWidth: order.status === 'placed' ? 1.5 : 1,
        borderColor: order.status === 'placed' ? theme.colors.marigold : theme.colors.line,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <Text variant="heading">
          {order.code} · {formatPaise(order.totalPaise)}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={2}>
          {order.items
            .map((i) => `${pieces(i)} × ${lang === 'ta' ? i.titleTa || i.title : i.title}`)
            .join(', ')}
        </Text>
        <Text variant="caption">{when}</Text>
        {due ? (
          <Text variant="caption" color="critical">
            {t('sellerOrders.replyBy', { time: due })}
          </Text>
        ) : (
          <OrderStatusPill status={order.status} seller />
        )}
      </View>
      <ChevronRight size={22} strokeWidth={1.75} color={theme.colors.inkMuted} />
    </Pressable>
  );
}
