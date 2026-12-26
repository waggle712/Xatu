import { DISPUTE_WINDOW_HOURS, formatPaise, type Language, type OrderView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Headset,
  MessageCircle,
  RotateCcw,
  Share2,
  Star,
} from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, RefreshControl, ScrollView, Share, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MakerAvatar } from '../../src/components/MakerAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { SwingTag } from '../../src/components/SwingTag';
import { toast } from '../../src/components/Toast';
import {
  Block,
  BrandHeader,
  Divider,
  IconButton,
  SectionTitle,
  Skeleton,
  Tag,
} from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { AgreedCard } from '../../src/features/customise/parts';
import { useFulfilmentEnabled } from '../../src/features/fulfilment/api';
import { slotPassed } from '../../src/features/fulfilment/format';
import {
  NoteCard,
  OrderTimeline,
  PickupCodeCard,
  PickupPlaceCard,
  useSlotText,
} from '../../src/features/fulfilment/parts';
import { GiftStatusCard } from '../../src/features/gifts/GiftStatusCard';
import { registerForPush } from '../../src/features/notifications/push';
import { useCancelOrder, useOrder, useSetCartItem } from '../../src/features/orders/api';
import { useMyReviews } from '../../src/features/trust/api';
import { useOrderPayment } from '../../src/features/payments/api';
import { refundState } from '../../src/features/payments/refund';
import { PayPanel } from '../../src/features/payments/PayPanel';
import { Bill } from '../../src/features/orders/Bill';
import { canReorder, pieceCount, pieces } from '../../src/features/orders/pieces';
import { ApiRequestError } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';

const ENDED = [
  'completed',
  'cancelled_by_buyer',
  'cancelled_by_seller',
  'refunded',
  'partially_refunded',
  'expired',
];

/** One order. Straight from checkout (?pay=1) it opens the payment sheet, then celebrates. */
export default function OrderScreen() {
  const { id, pay } = useLocalSearchParams<{ id: string; pay?: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const query = useOrder(id);
  const pull = useRefreshByUser(query.refetch);
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;
  const fromCheckout = pay === '1';
  const paid = !!query.data?.timeline.some((s) => s.status === 'placed');

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader
          title={query.data ? t('order.title', { code: query.data.code }) : t('v.order.title')}
          right={
            <IconButton
              label={t('v.help.title')}
              icon={<Headset size={22} color={theme.colors.ink} />}
              onPress={() => router.push('/help' as never)}
            />
          }
        />
      </View>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, gap: theme.space[2], paddingBottom: theme.space[6] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <OfflineBanner />
        {gone ? (
          <EmptyState art="orders" title={t('order.notFound')} body={t('order.notFoundBody')} />
        ) : query.isPending ? (
          <Block>
            <Skeleton height={64} />
            <Skeleton height={180} />
            <Skeleton height={96} />
          </Block>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        ) : fromCheckout && paid ? (
          <Success order={query.data} onTrack={() => router.setParams({ pay: undefined })} />
        ) : (
          <OrderDetails order={query.data} autoPay={fromCheckout} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

// ───────────────────────────── Success ─────────────────────────────

/** Shown once, only after the server has confirmed the payment. */
function Success({ order, onTrack }: { order: OrderView; onTrack: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const reduced = useReducedMotion();
  const tick = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    if (!reduced) tick.value = withDelay(150, withSpring(1, { damping: 12, stiffness: 180 }));
  }, [reduced, tick]);
  const tickStyle = useAnimatedStyle(() => ({ transform: [{ scale: tick.value }] }));
  const first = order.items[0];
  const name = order.seller.businessName;

  return (
    <>
      <Block style={{ gap: theme.space[4] }}>
        <View style={{ gap: theme.space[2] }}>
          <Animated.View
            style={[
              {
                width: 56,
                height: 56,
                borderRadius: 28,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.colors.marigold,
              },
              tickStyle,
            ]}
          >
            <Check size={32} strokeWidth={3} color={theme.colors.onMarigold} />
          </Animated.View>
          <Text variant="hero" accessibilityRole="header">
            {t('v.success.title')}
          </Text>
          <Text color="inkMuted">{t('v.success.next', { name })}</Text>
        </View>
        {first?.photo ? (
          <View>
            <XImage image={first.photo} aspectRatio={1.3} accessibilityLabel="" />
            <SwingTag style={{ position: 'absolute', left: 12, right: 40, bottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text variant="heading" numberOfLines={1} maxFontSizeMultiplier={1.4}>
                  {language === 'ta' ? first.titleTa || first.title : first.title}
                </Text>
                <Text
                  variant="caption"
                  color="inkMuted"
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.4}
                >
                  {t('v.by', { name })}
                </Text>
              </View>
            </SwingTag>
          </View>
        ) : null}
      </Block>
      <Block>
        <Bill
          rows={[
            { label: t('v.order.id'), value: order.code },
            {
              label: t('v.order.how'),
              value: t(`checkout.modes.${order.fulfilmentMode}`),
            },
          ]}
          total={{ label: t('v.summary.totalPaid'), value: formatPaise(order.totalPaise) }}
        />
      </Block>
      <Block>
        <Button label={t('v.success.track')} onPress={onTrack} />
        <Button
          variant="secondary"
          label={t('v.success.continue')}
          onPress={() => router.dismissTo('/home')}
        />
        <Button
          variant="tonal"
          label={t('v.success.share')}
          icon={<Share2 size={18} color={theme.colors.brand} />}
          onPress={() => void Share.share({ message: t('v.success.shareMessage') })}
        />
      </Block>
    </>
  );
}

// ───────────────────────────── Details ─────────────────────────────

function OrderDetails({ order, autoPay }: { order: OrderView; autoPay: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const cancel = useCancelOrder(order.id);
  const payment = useOrderPayment(order);
  const fulfilment = useFulfilmentEnabled();
  const slotText = useSlotText();
  const setItem = useSetCartItem();
  const paid = order.timeline.some((s) => s.status === 'placed');
  const refund = refundState(order, payment.data);
  useEffect(() => {
    if (fulfilment && order.status === 'placed') void registerForPush(true);
  }, [fulfilment, order.status]);
  const until = order.expiresAt
    ? new Date(order.expiresAt).toLocaleTimeString(language === 'ta' ? 'ta-IN' : 'en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    : null;
  const ended = ENDED.includes(order.status);
  const cancelled = order.status.startsWith('cancelled') || order.status === 'expired';

  const reorder = async () => {
    try {
      for (const [i, item] of order.items.entries()) {
        await setItem.mutateAsync({
          variantId: item.variantId,
          quantity: item.quantity,
          replaceCart: i === 0,
        });
      }
      toast(t('v.order.reordered'), {
        action: { label: t('bag.view'), onPress: () => router.push('/bag') },
      });
    } catch (err) {
      Alert.alert(t('bag.addFailed'), errorMessage(err, t));
    }
  };

  const makerName = order.seller.businessName;
  const line =
    order.status === 'awaiting_payment'
      ? t('order.awaitingTitle', { time: until ?? '' })
      : order.status === 'expired'
        ? t('order.expiredBody')
        : order.status === 'placed' && order.respondBy
          ? t('fulfil.waitingMaker', { name: makerName })
          : order.pickupSlot && !ended
            ? slotText(order.pickupSlot)
            : t(
                `v.order.statusHint.${cancelled ? 'cancelled' : order.status === 'completed' ? 'completed' : 'active'}`,
              );

  return (
    <>
      <Block style={{ gap: theme.space[4] }}>
        <View style={{ gap: theme.space[1] }} accessibilityLiveRegion="polite">
          <Text
            variant="display"
            accessibilityRole="header"
            color={cancelled ? 'critical' : 'brand'}
          >
            {t(`orderStatus.${order.status}`)}
          </Text>
          <Text color="inkMuted">{line}</Text>
        </View>
        {order.status === 'awaiting_payment' ? (
          <>
            <Text>{t('order.awaitingBody')}</Text>
            <PayPanel order={order} autoStart={autoPay} />
          </>
        ) : null}
        {payment.data && refund ? (
          <NoteCard
            title={
              refund === 'coming'
                ? t('pay.refundTitle')
                : t(refund === 'refunded' ? 'pay.refundedAmount' : 'pay.partlyRefunded', {
                    amount: formatPaise(payment.data.refundedPaise),
                  })
            }
            body={
              refund !== 'coming'
                ? t('pay.refundDoneBody')
                : cancelled && order.status !== 'expired'
                  ? t('pay.refundCancelledBody', { amount: formatPaise(payment.data.amountPaise) })
                  : t('pay.refundBody')
            }
          />
        ) : null}
        {slotPassed(order) ? (
          <NoteCard title={t('fulfil.slotPassed')} body={t('fulfil.slotPassedBody')} />
        ) : null}
      </Block>

      {order.pickupCode && !ended ? (
        <PickupCodeCard code={order.pickupCode} makerName={makerName} mode={order.fulfilmentMode} />
      ) : null}
      {order.fulfilmentMode === 'pickup' && paid && !ended ? (
        <PickupPlaceCard slot={order.pickupSlot} place={order.pickupPlace} makerName={makerName} />
      ) : null}

      {paid ? (
        <Block>
          <OrderTimeline
            order={order}
            makerName={makerName}
            slotLabel={order.pickupSlot ? slotText(order.pickupSlot) : null}
          />
        </Block>
      ) : null}

      <Block>
        <SectionTitle title={t('orders.items', { count: pieceCount(order.items) })} />
        {order.items.map((i) => (
          <View
            key={i.variantId}
            style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}
          >
            <View style={{ width: 64 }}>
              <XImage image={i.photo ?? null} aspectRatio={1} accessibilityLabel="" />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="label" numberOfLines={2}>
                {language === 'ta' ? i.titleTa || i.title : i.title}
              </Text>
              {i.customisation || i.variantLabel ? (
                <Text variant="caption" color="inkMuted">
                  {i.customisation ? t('v.order.madeForYou') : i.variantLabel}
                </Text>
              ) : null}
              <Text variant="caption" color="inkMuted">
                {t('v.order.qty', { count: pieces(i) })}
              </Text>
            </View>
            <Text variant="label">{formatPaise(i.lineTotalPaise)}</Text>
          </View>
        ))}
        <Divider />
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('catalog.page.maker', { name: makerName })}
          onPress={() => router.push(`/s/${order.seller.handle}`)}
          style={{
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[3],
          }}
        >
          <MakerAvatar name={makerName} size={40} />
          <View style={{ flex: 1 }}>
            <Text variant="heading">{makerName}</Text>
            <Text variant="caption" color="inkMuted">
              {[order.seller.areaName, order.seller.city].filter(Boolean).join(', ')}
            </Text>
          </View>
          <ChevronRight size={20} color={theme.colors.inkMuted} />
        </Pressable>
        {fulfilment && paid ? (
          <Button
            variant="secondary"
            label={t('v.order.chat')}
            icon={<MessageCircle size={20} color={theme.colors.brand} />}
            onPress={() => router.push(`/chat/${order.id}` as never)}
          />
        ) : null}
      </Block>

      {order.items.map((i) => {
        const agreed = i.customisation;
        return agreed ? (
          <AgreedCard
            key={i.id}
            agreed={agreed}
            onOpen={() => router.push(`/customisation/${agreed.requestId}` as never)}
          />
        ) : null;
      })}

      <TrustActions order={order} />

      {order.gift ? <GiftStatusCard gift={order.gift} /> : null}

      <Block>
        <SectionTitle title={t('v.summary.title')} />
        <Bill
          rows={[
            { label: t('v.order.id'), value: order.code },
            { label: t('v.order.date'), value: when(order.createdAt, language) },
            {
              label: t('v.order.payment'),
              value:
                refund === 'coming'
                  ? t('pay.refundComing')
                  : refund === 'refunded'
                    ? t('pay.refundedTitle')
                    : paid
                      ? t('v.order.paid')
                      : t('v.order.unpaid'),
            },
            {
              label: t('v.summary.items', { count: pieceCount(order.items) }),
              value: formatPaise(order.subtotalPaise),
            },
            {
              label: t(`checkout.modes.${order.fulfilmentMode}`),
              value:
                order.deliveryFeePaise > 0
                  ? formatPaise(order.deliveryFeePaise)
                  : t('checkout.free'),
            },
          ]}
          total={{
            label: paid ? t('v.summary.totalPaid') : t('v.summary.total'),
            value: formatPaise(order.totalPaise),
          }}
        />
      </Block>

      {order.address ? (
        <Block style={{ gap: theme.space[1] }}>
          <SectionTitle title={t('checkout.deliverTo')} />
          <Text>{order.address.name}</Text>
          <Text color="inkMuted">
            {[
              order.address.line1,
              order.address.line2,
              order.address.landmark,
              `${order.address.city} ${order.address.pincode}`,
            ]
              .filter(Boolean)
              .join(', ')}
          </Text>
        </Block>
      ) : null}

      <View style={{ gap: theme.space[3], padding: theme.space[4] }}>
        {ended && canReorder(order.items) ? (
          <Button
            label={t('v.order.reorder')}
            icon={<RotateCcw size={18} color={theme.colors.onMarigold} />}
            loading={setItem.isPending}
            onPress={() => void reorder()}
          />
        ) : null}
        {ended ? (
          <Button
            variant="secondary"
            label={t('v.success.continue')}
            onPress={() => router.dismissTo('/home')}
          />
        ) : null}
        {order.canCancel ? (
          <Button
            variant="secondary"
            label={t('order.cancel')}
            loading={cancel.isPending}
            onPress={() =>
              Alert.alert(
                t('order.cancelTitle'),
                t(order.status === 'placed' ? 'order.cancelPaidBody' : 'order.cancelBody'),
                [
                  { text: t('order.keep'), style: 'cancel' },
                  {
                    text: t('order.cancel'),
                    style: 'destructive',
                    onPress: () =>
                      cancel.mutate(undefined, {
                        onError: (err) =>
                          Alert.alert(t('order.cancelFailed'), errorMessage(err, t)),
                      }),
                  },
                ],
              )
            }
          />
        ) : null}
      </View>
    </>
  );
}

const when = (iso: string, language: Language) =>
  new Date(iso).toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

/** After handover: review each item, and report a problem within the 48-hour window. */
function TrustActions({ order }: { order: OrderView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const done = ['completed', 'partially_refunded', 'in_dispute'].includes(order.status);
  const reviews = useMyReviews(done ? order.items.map((i) => i.id) : []);
  if (!done) return null;
  const completedAt = [...order.timeline].reverse().find((s) => s.status === 'completed')?.at;
  const inWindow =
    order.status === 'completed' &&
    !!completedAt &&
    Date.now() - new Date(completedAt).getTime() < DISPUTE_WINDOW_HOURS * 3600_000;
  const reviewed = new Set((reviews.data?.items ?? []).map((r) => r.orderItemId));
  return (
    <Block>
      {order.status !== 'in_dispute'
        ? order.items.map((i) => {
            const title = language === 'ta' ? i.titleTa || i.title : i.title;
            const isDone = reviewed.has(i.id);
            return (
              <View
                key={i.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
              >
                <Text variant="label" numberOfLines={2} style={{ flex: 1 }}>
                  {title}
                </Text>
                {isDone ? (
                  <Tag label={t('v.trust.review.reviewed')} />
                ) : (
                  <Button
                    size="small"
                    variant="tonal"
                    label={t('v.trust.review.write')}
                    icon={<Star size={16} color={theme.colors.brand} />}
                    onPress={() =>
                      router.push({
                        pathname: '/review',
                        params: { orderItemId: i.id, title },
                      } as never)
                    }
                  />
                )}
              </View>
            );
          })
        : null}
      {inWindow || order.status === 'in_dispute' ? (
        <Button
          variant="secondary"
          label={t(
            order.status === 'in_dispute' ? 'v.trust.dispute.view' : 'v.trust.dispute.entry',
          )}
          icon={<AlertTriangle size={18} color={theme.colors.brand} />}
          onPress={() => router.push(`/dispute/${order.id}` as never)}
        />
      ) : null}
    </Block>
  );
}
