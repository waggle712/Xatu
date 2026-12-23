import { formatPaise, type OrderView } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Bell, ChevronRight, MapPin, MessageCircle, Package, RotateCcw } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import {
  BrandHeader,
  Card,
  IconButton,
  PageTitle,
  Press,
  Rise,
  Skeleton,
  Skyline,
} from '../src/components/varor';
import { XImage } from '../src/components/XImage';
import { useCheckoutEnabled, useOrders } from '../src/features/orders/api';
import { OrderStatusPill } from '../src/features/orders/parts';
import { OrderAgainRow } from '../src/features/orders/OrderAgainRow';
import { useReorder } from '../src/features/orders/reorder';
import { canReorder, pieceCount } from '../src/features/orders/pieces';
import { errorMessage } from '../src/lib/errors';
import { useRefreshByUser } from '../src/lib/useRefreshByUser';
import { useSession } from '../src/store/session';

type Filter = 'all' | 'ongoing' | 'completed' | 'cancelled';
const ONGOING = [
  'awaiting_payment',
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'out_for_delivery',
  'in_dispute',
];
const CANCELLED = ['cancelled_by_buyer', 'cancelled_by_seller', 'expired', 'refunded'];

const group = (o: OrderView): Exclude<Filter, 'all'> =>
  ONGOING.includes(o.status) ? 'ongoing' : CANCELLED.includes(o.status) ? 'cancelled' : 'completed';

/** My Orders: filter chips, order cards with photos, Track / Chat / Reorder. */
export default function OrdersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useCheckoutEnabled();
  const orders = useOrders();
  const pull = useRefreshByUser(orders.refetch);
  const [filter, setFilter] = useState<Filter>('all');
  const list = orders.data ?? [];
  const counts = useMemo(() => {
    const c = { all: list.length, ongoing: 0, completed: 0, cancelled: 0 };
    for (const o of list) c[group(o)]++;
    return c;
  }, [list]);
  const shown = filter === 'all' ? list : list.filter((o) => group(o) === filter);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader
          right={
            <IconButton
              label={t('notifications.title')}
              icon={<Bell size={22} color={theme.colors.ink} />}
              onPress={() => router.push('/notifications' as never)}
            />
          }
        />
      </View>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <PageTitle title={t('orders.title')} subtitle={t('v.orders.subtitle')} />
        <OfflineBanner />
        {enabled && filter === 'all' ? <OrderAgainRow source="orders" /> : null}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.space[2] }}
        >
          {(['all', 'ongoing', 'completed', 'cancelled'] as Filter[]).map((f) => (
            <Chip
              key={f}
              label={t('v.orders.filter', { name: t(`v.orders.${f}`), count: counts[f] })}
              selected={filter === f}
              onPress={() => setFilter(f)}
            />
          ))}
        </ScrollView>
        {!enabled ? (
          <EmptyState title={t('orders.none')} body={t('orders.empty')} />
        ) : orders.isPending ? (
          <>
            <Skeleton height={170} radius={24} />
            <Skeleton height={170} radius={24} />
          </>
        ) : orders.isError ? (
          <ErrorState
            message={errorMessage(orders.error, t)}
            onRetry={() => void orders.refetch()}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            title={t('orders.none')}
            body={t('orders.empty')}
            action={<Button label={t('social.browse')} onPress={() => router.navigate('/home')} />}
          />
        ) : (
          shown.map((o, i) => (
            <Rise key={o.id} index={i}>
              <OrderCard order={o} />
            </Rise>
          ))
        )}
        {orders.hasNextPage ? (
          <Button
            variant="secondary"
            label={t('v.orders.older')}
            loading={orders.isFetchingNextPage}
            onPress={() => void orders.fetchNextPage()}
          />
        ) : null}
        <Skyline height={70} variant="line" />
      </ScrollView>
    </SafeAreaView>
  );
}

function OrderCard({ order }: { order: OrderView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const count = pieceCount(order.items);
  const g = group(order);
  const paid = order.timeline.some((s) => s.status === 'placed');
  const date = new Date(order.createdAt).toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
  const again = useReorder('orders');
  const reorder = () => again.run(order.id);
  const open = () => router.push(`/order/${order.id}`);

  return (
    <Card style={{ gap: theme.space[3] }}>
      <Press
        accessibilityRole="link"
        accessibilityLabel={`${order.code}, ${order.seller.businessName}, ${t(`orderStatus.${order.status}`)}, ${formatPaise(order.totalPaise)}`}
        onPress={open}
        style={{ gap: theme.space[3] }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <Package size={22} color={theme.colors.brand} />
          <View style={{ flex: 1 }}>
            <Text variant="heading">{t('v.orders.order', { code: order.code })}</Text>
            <Text variant="caption" color="inkMuted">
              {date}
            </Text>
          </View>
          <OrderStatusPill status={order.status} />
          <ChevronRight size={20} color={theme.colors.inkMuted} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          {order.items.slice(0, 3).map((i) => (
            <View key={i.variantId} style={{ width: 60 }}>
              <XImage
                image={i.photo ?? null}
                aspectRatio={1}
                borderRadius={12}
                accessibilityLabel=""
              />
            </View>
          ))}
          <View style={{ flex: 1, paddingLeft: theme.space[2] }}>
            <Text variant="label">{t('orders.items', { count })}</Text>
            <Text variant="caption" color="inkMuted" numberOfLines={1}>
              {order.seller.businessName}
            </Text>
          </View>
          <Text variant="title">{formatPaise(order.totalPaise)}</Text>
        </View>
      </Press>
      <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
        {g === 'ongoing' ? (
          <>
            <Button
              style={{ flex: 1 }}
              size="small"
              variant="secondary"
              label={order.status === 'awaiting_payment' ? t('v.orders.pay') : t('v.orders.track')}
              icon={<MapPin size={16} color={theme.colors.brand} />}
              onPress={open}
            />
            {paid ? (
              <Button
                style={{ flex: 1 }}
                size="small"
                variant="tonal"
                label={t('v.order.chat')}
                icon={<MessageCircle size={16} color={theme.colors.brand} />}
                onPress={() => router.push(`/chat/${order.id}` as never)}
              />
            ) : null}
          </>
        ) : (
          <>
            <Button
              style={{ flex: 1 }}
              size="small"
              variant="secondary"
              label={t('v.orders.details')}
              onPress={open}
            />
            {canReorder(order.items) ? (
              <Button
                style={{ flex: 1 }}
                size="small"
                variant="tonal"
                label={t('v.order.reorder')}
                icon={<RotateCcw size={16} color={theme.colors.brand} />}
                loading={again.pending}
                onPress={reorder}
              />
            ) : null}
          </>
        )}
      </View>
    </Card>
  );
}
