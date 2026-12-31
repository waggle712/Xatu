import { formatPaise, type OrderView } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ChevronRight, MessageCircle, RotateCcw } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useNavScroll, useNavSpace } from '../../src/components/floatingNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { Block, PageTitle, Press, Skeleton } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { SignInInvite } from '../../src/features/auth/SignInInvite';
import { useCheckoutEnabled, useOrders } from '../../src/features/orders/api';
import { OrderAgainRow } from '../../src/features/orders/OrderAgainRow';
import { useReorder } from '../../src/features/orders/reorder';
import { canReorder } from '../../src/features/orders/pieces';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';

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

/** The buyer's orders, newest first, each led by where it is now. */
export default function OrdersScreen() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return signedIn ? <Orders /> : <GuestOrders />;
}

function GuestOrders() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: theme.space[4] }}>
        <SignInInvite title={t('v.guest.ordersTitle')} body={t('v.guest.ordersBody')} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Orders() {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const enabled = useCheckoutEnabled();
  const orders = useOrders();
  const pull = useRefreshByUser(orders.refetch);
  const [filter, setFilter] = useState<Filter>('all');
  const list = orders.data ?? [];
  const shown = filter === 'all' ? list : list.filter((o) => group(o) === filter);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          paddingHorizontal: theme.space[4],
          paddingTop: theme.space[2],
          paddingBottom: theme.space[1],
        }}
      >
        <PageTitle title={t('orders.title')} />
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: theme.space[2],
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[2],
          }}
        >
          {(['all', 'ongoing', 'completed', 'cancelled'] as Filter[]).map((f) => (
            <Chip
              key={f}
              label={t(`v.orders.${f}`)}
              accessibilityLabel={t('v.orders.filter', { name: t(`v.orders.${f}`) })}
              selected={filter === f}
              onPress={() => setFilter(f)}
            />
          ))}
        </ScrollView>
      </View>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: theme.space[2],
          paddingBottom: theme.space[6] + space,
        }}
        {...navScroll}
        refreshControl={<RefreshControl {...pull} />}
      >
        <OfflineBanner />
        {enabled && filter === 'all' ? <OrderAgainRow source="orders" /> : null}
        {enabled && orders.isPending ? (
          <>
            {[0, 1, 2].map((i) => (
              <Block key={i} style={{ gap: theme.space[3] }}>
                <Skeleton height={24} width="50%" />
                <Skeleton height={64} />
                <Skeleton height={44} />
              </Block>
            ))}
          </>
        ) : enabled && orders.isError ? (
          <ErrorState
            message={errorMessage(orders.error, t)}
            onRetry={() => void orders.refetch()}
          />
        ) : !enabled || shown.length === 0 ? (
          <EmptyState
            art="orders"
            title={t(list.length ? 'v.orders.noneHere' : 'orders.none')}
            body={t(list.length ? 'v.orders.noneHereBody' : 'orders.empty')}
            action={
              list.length ? undefined : (
                <Button label={t('social.browse')} onPress={() => router.navigate('/home')} />
              )
            }
          />
        ) : (
          shown.map((o) => <OrderRow key={o.id} order={o} />)
        )}
        {orders.hasNextPage ? (
          <View style={{ padding: theme.space[4] }}>
            <Button
              variant="secondary"
              label={t('v.orders.older')}
              loading={orders.isFetchingNextPage}
              onPress={() => void orders.fetchNextPage()}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** What is happening with it, what it is, and the one or two things to do next. */
function OrderRow({ order }: { order: OrderView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const g = group(order);
  const paid = order.timeline.some((s) => s.status === 'placed');
  const date = new Date(order.createdAt).toLocaleDateString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
  const again = useReorder('orders');
  const open = () => router.push(`/order/${order.id}`);
  const first = order.items[0];
  const title = first ? (language === 'ta' ? first.titleTa || first.title : first.title) : '';
  const more = order.items.length - 1;
  const status = t(`orderStatus.${order.status}`);

  return (
    <Block>
      <Press
        accessibilityRole="link"
        accessibilityLabel={`${status}, ${title}, ${order.seller.businessName}, ${formatPaise(order.totalPaise)}, ${order.code}`}
        onPress={open}
        style={{ gap: theme.space[3] }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <View style={{ flex: 1 }}>
            <Text
              variant="heading"
              color={
                g === 'cancelled'
                  ? 'inkMuted'
                  : order.status === 'awaiting_payment'
                    ? 'critical'
                    : 'brand'
              }
            >
              {status}
            </Text>
            <Text variant="caption" color="inkMuted">
              {date}
            </Text>
          </View>
          <ChevronRight size={20} color={theme.colors.inkMuted} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <View style={{ width: 72 }}>
            <XImage image={first?.photo ?? null} aspectRatio={1} accessibilityLabel="" />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="label" numberOfLines={2}>
              {more > 0 ? t('v.orders.andMore', { title, count: more }) : title}
            </Text>
            <Text variant="caption" color="inkMuted" numberOfLines={1}>
              {order.seller.businessName}
            </Text>
            <Text variant="price">{formatPaise(order.totalPaise)}</Text>
          </View>
        </View>
      </Press>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        <Button
          style={{ flexGrow: 1 }}
          size="small"
          variant={order.status === 'awaiting_payment' ? 'primary' : 'secondary'}
          label={t(
            order.status === 'awaiting_payment'
              ? 'v.orders.pay'
              : g === 'ongoing'
                ? 'v.orders.track'
                : 'v.orders.details',
          )}
          onPress={open}
        />
        {g === 'ongoing' && paid ? (
          <Button
            style={{ flexGrow: 1 }}
            size="small"
            variant="tonal"
            label={t('v.order.chat')}
            icon={<MessageCircle size={16} color={theme.colors.brand} />}
            onPress={() => router.push(`/chat/${order.id}` as never)}
          />
        ) : null}
        {g !== 'ongoing' && canReorder(order.items) ? (
          <Button
            style={{ flexGrow: 1 }}
            size="small"
            variant="tonal"
            label={t('v.order.reorder')}
            icon={<RotateCcw size={16} color={theme.colors.brand} />}
            loading={again.pending}
            onPress={() => again.run(order.id)}
          />
        ) : null}
      </View>
    </Block>
  );
}
