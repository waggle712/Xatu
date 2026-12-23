import { DISPUTE_WINDOW_HOURS, formatPaise, type OrderView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  Bike,
  CalendarDays,
  Check,
  CircleX,
  Clock,
  CreditCard,
  FileText,
  Headset,
  MessageCircle,
  PackageCheck,
  RotateCcw,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Star,
  Store,
} from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, RefreshControl, ScrollView, Share, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { toast } from '../../src/components/Toast';
import {
  BrandHeader,
  Card,
  Divider,
  IconBubble,
  IconButton,
  Rise,
  Skeleton,
  Skyline,
  Tag,
} from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { DEMO_IMAGES } from '../../src/demo/images';
import { AgreedCard } from '../../src/features/customise/parts';
import { useFulfilmentEnabled } from '../../src/features/fulfilment/api';
import { orderSteps, slotPassed } from '../../src/features/fulfilment/format';
import {
  NoteCard,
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
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <OfflineBanner />
        {gone ? (
          <EmptyState title={t('order.notFound')} body={t('order.notFoundBody')} />
        ) : query.isPending ? (
          <>
            <Skeleton height={110} radius={24} />
            <Skeleton height={70} radius={20} />
            <Skeleton height={160} radius={20} />
          </>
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

function Success({ order, onTrack }: { order: OrderView; onTrack: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const reduced = useReducedMotion();
  const tick = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    if (!reduced) tick.value = withDelay(150, withSpring(1, { damping: 9, stiffness: 160 }));
  }, [reduced, tick]);
  const tickStyle = useAnimatedStyle(() => ({
    transform: [{ scale: tick.value }],
    opacity: Math.min(1, tick.value * 1.5),
  }));
  const steps = orderSteps(order);

  return (
    <View style={{ gap: theme.space[4] }}>
      <View style={{ alignItems: 'center', gap: theme.space[2], paddingTop: theme.space[2] }}>
        {!reduced ? <Confetti /> : null}
        <Animated.View
          style={[
            {
              width: 76,
              height: 76,
              borderRadius: 38,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.colors.sage,
            },
            tickStyle,
          ]}
        >
          <Check size={42} strokeWidth={3} color="#fff" />
        </Animated.View>
        <Text variant="display" accessibilityRole="header" style={{ textAlign: 'center' }}>
          {t('v.success.title')}
        </Text>
        <Text color="inkMuted" style={{ textAlign: 'center', maxWidth: 300 }}>
          {t('v.success.body')}
        </Text>
      </View>
      <InfoStrip order={order} refund={null} />
      <Card style={{ gap: theme.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <IconBubble>
            {order.fulfilmentMode === 'pickup' ? (
              <Store size={22} color={theme.colors.brand} />
            ) : (
              <Bike size={22} color={theme.colors.brand} />
            )}
          </IconBubble>
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="inkMuted">
              {t(`checkout.modes.${order.fulfilmentMode}`)}
            </Text>
            <Text variant="heading">
              {t('v.success.next', { name: order.seller.businessName })}
            </Text>
          </View>
        </View>
        <Stepper steps={steps} mode={order.fulfilmentMode} />
      </Card>
      <Card tone="sage" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="title" color="brand">
            {t('v.success.supportingTitle')}
          </Text>
          <Text variant="caption" color="inkMuted">
            {t('v.success.supportingBody')}
          </Text>
        </View>
        <Image
          source={DEMO_IMAGES['i-support-makers']}
          style={{ width: 84, height: 74 }}
          contentFit="contain"
          accessible={false}
        />
      </Card>
      <Button label={t('v.success.track')} onPress={onTrack} />
      <Button
        variant="secondary"
        label={t('v.success.continue')}
        icon={<ShoppingBag size={20} color={theme.colors.brand} />}
        onPress={() => router.dismissTo('/home')}
      />
      <Button
        variant="tonal"
        label={t('v.success.share')}
        icon={<Share2 size={18} color={theme.colors.brand} />}
        onPress={() => void Share.share({ message: t('v.success.shareMessage') })}
      />
      <Skyline height={80} variant="line" />
    </View>
  );
}

/** Falling paper bits, about two seconds. Decorative only. */
function Confetti() {
  const theme = useTheme();
  const colors = [theme.colors.sage, theme.colors.gold, theme.colors.coral, theme.colors.brandFill];
  const bits = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        x: ((i * 53) % 320) - 160,
        delay: (i % 6) * 70,
        rot: (i * 47) % 360,
        c: i % 4,
      })),
    [],
  );
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 200, alignItems: 'center' }}
      accessible={false}
    >
      {bits.map((b, i) => (
        <Bit key={i} {...b} color={colors[b.c]!} />
      ))}
    </View>
  );
}

function Bit({ x, delay, rot, color }: { x: number; delay: number; rot: number; color: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }));
  }, [delay, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.85 ? 1 : (1 - p.value) * 6,
    transform: [
      { translateX: x * (0.4 + p.value * 0.6) },
      { translateY: -10 + p.value * 190 },
      { rotate: `${rot + p.value * 360}deg` },
    ],
  }));
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          top: 0,
          width: 8,
          height: 14,
          borderRadius: 2,
          backgroundColor: color,
        },
        style,
      ]}
    />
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
  const steps = orderSteps(order);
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

  const hero = cancelled
    ? { icon: <CircleX size={30} color={theme.colors.critical} />, tone: 'coral' as const }
    : order.status === 'completed'
      ? { icon: <PackageCheck size={30} color={theme.colors.brand} />, tone: 'sage' as const }
      : order.status === 'awaiting_payment'
        ? { icon: <Clock size={30} color={theme.colors.goldText} />, tone: 'warm' as const }
        : {
            icon:
              order.fulfilmentMode === 'pickup' ? (
                <Store size={30} color={theme.colors.brand} />
              ) : (
                <Bike size={30} color={theme.colors.brand} />
              ),
            tone: 'sage' as const,
          };

  return (
    <View style={{ gap: theme.space[4] }}>
      <View style={{ gap: 2 }}>
        <Text variant="display" accessibilityRole="header">
          {t('v.order.title')}
        </Text>
        <Text color="inkMuted">{t('v.order.subtitle', { code: order.code })}</Text>
      </View>

      <Rise>
        <Card tone={hero.tone} style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <IconBubble size={56} tone="warm">
              {hero.icon}
            </IconBubble>
            <View style={{ flex: 1, gap: 2 }} accessibilityLiveRegion="polite">
              <Text variant="title">{t(`orderStatus.${order.status}`)}</Text>
              <Text variant="caption" color="inkMuted">
                {order.status === 'awaiting_payment'
                  ? t('order.awaitingTitle', { time: until ?? '' })
                  : order.status === 'placed' && order.respondBy
                    ? t('fulfil.waitingMaker', { name: order.seller.businessName })
                    : order.pickupSlot && !ended
                      ? slotText(order.pickupSlot)
                      : t(
                          `v.order.statusHint.${cancelled ? 'cancelled' : order.status === 'completed' ? 'completed' : 'active'}`,
                        )}
              </Text>
            </View>
          </View>
          {steps.length > 0 ? <Stepper steps={steps} mode={order.fulfilmentMode} /> : null}
        </Card>
      </Rise>

      <InfoStrip order={order} refund={refund} />

      {order.status === 'awaiting_payment' ? (
        <Card style={{ gap: theme.space[2] }}>
          <Text variant="caption" color="inkMuted">
            {t('order.awaitingBody')}
          </Text>
          <PayPanel order={order} autoStart={autoPay} />
        </Card>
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
      ) : order.status === 'expired' ? (
        <Text color="inkMuted">{t('order.expiredBody')}</Text>
      ) : null}

      {order.pickupCode && !ended ? (
        <PickupCodeCard
          code={order.pickupCode}
          makerName={order.seller.businessName}
          mode={order.fulfilmentMode}
        />
      ) : null}
      {slotPassed(order) ? (
        <NoteCard title={t('fulfil.slotPassed')} body={t('fulfil.slotPassedBody')} />
      ) : null}
      {order.fulfilmentMode === 'pickup' && paid && !ended ? (
        <PickupPlaceCard
          slot={order.pickupSlot}
          place={order.pickupPlace}
          makerName={order.seller.businessName}
        />
      ) : null}

      <View style={{ gap: theme.space[2] }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}
        >
          <Text variant="title">{t('v.order.items')}</Text>
          <Text variant="caption" color="inkMuted">
            {t('orders.items', { count: pieceCount(order.items) })}
          </Text>
        </View>
        <Card style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <View style={{ flex: 1 }}>
              <Text
                variant="heading"
                onPress={() => router.push(`/s/${order.seller.handle}`)}
                accessibilityRole="link"
              >
                {order.seller.businessName}
              </Text>
              <Text variant="caption" color="inkMuted">
                {[order.seller.areaName, order.seller.city].filter(Boolean).join(' · ')}
              </Text>
            </View>
            {fulfilment && paid ? (
              <Button
                size="small"
                variant="tonal"
                label={t('v.order.chat')}
                icon={<MessageCircle size={16} color={theme.colors.brand} />}
                onPress={() => router.push(`/chat/${order.id}` as never)}
              />
            ) : null}
          </View>
          <Divider />
          {order.items.map((i) => (
            <View
              key={i.variantId}
              style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}
            >
              <View style={{ width: 56 }}>
                <XImage
                  image={i.photo ?? null}
                  aspectRatio={1}
                  borderRadius={12}
                  accessibilityLabel=""
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={2}>
                  {language === 'ta' ? i.titleTa || i.title : i.title}
                </Text>
                <Text variant="caption" color="inkMuted">
                  {[
                    i.customisation ? t('v.order.madeForYou') : i.variantLabel,
                    t('v.order.qty', { count: pieces(i) }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text variant="label">{formatPaise(i.lineTotalPaise)}</Text>
            </View>
          ))}
        </Card>
      </View>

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

      <Card style={{ gap: theme.space[2] }}>
        <Text variant="title">{t('v.summary.title')}</Text>
        <Row
          label={t('v.summary.items', { count: pieceCount(order.items) })}
          value={formatPaise(order.subtotalPaise)}
        />
        <Row
          label={t('checkout.deliveryFee')}
          value={
            order.deliveryFeePaise > 0 ? formatPaise(order.deliveryFeePaise) : t('checkout.free')
          }
        />
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginTop: theme.space[1],
            padding: theme.space[3],
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.sageSoft,
          }}
        >
          <Text variant="heading">{paid ? t('v.summary.totalPaid') : t('v.summary.total')}</Text>
          <Text variant="title">{formatPaise(order.totalPaise)}</Text>
        </View>
      </Card>

      <TrustActions order={order} />

      {order.gift ? <GiftStatusCard gift={order.gift} /> : null}

      {order.address ? (
        <Card style={{ gap: theme.space[1] }}>
          <Text variant="label" color="inkMuted">
            {t('checkout.deliverTo')}
          </Text>
          <Text>
            {[
              order.address.name,
              order.address.line1,
              order.address.line2,
              order.address.landmark,
              `${order.address.city} – ${order.address.pincode}`,
            ]
              .filter(Boolean)
              .join(', ')}
          </Text>
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
        {ended && canReorder(order.items) ? (
          <Button
            style={{ flex: 1 }}
            variant="secondary"
            label={t('v.order.reorder')}
            icon={<RotateCcw size={18} color={theme.colors.brand} />}
            loading={setItem.isPending}
            onPress={() => void reorder()}
          />
        ) : null}
        <Button
          style={{ flex: 1 }}
          label={t('v.success.continue')}
          icon={<ShoppingCart size={18} color={theme.colors.onMarigold} />}
          onPress={() => router.dismissTo('/home')}
        />
      </View>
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
                      onError: (err) => Alert.alert(t('order.cancelFailed'), errorMessage(err, t)),
                    }),
                },
              ],
            )
          }
        />
      ) : null}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
      <Text color="inkMuted" style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Text>{value}</Text>
    </View>
  );
}

/** Order ID · Date · Payment, in one strip. */
function InfoStrip({
  order,
  refund,
}: {
  order: OrderView;
  refund: ReturnType<typeof refundState>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const paid = order.timeline.some((s) => s.status === 'placed');
  const date = new Date(order.createdAt).toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
  const cells = [
    { icon: FileText, label: t('v.order.id'), value: order.code },
    { icon: CalendarDays, label: t('v.order.date'), value: date },
    {
      icon: CreditCard,
      label: t('v.order.payment'),
      value:
        refund === 'coming'
          ? t('pay.refundComing')
          : refund === 'refunded'
            ? t('pay.refundedTitle')
            : paid
              ? t('v.order.paid')
              : t('v.order.unpaid'),
      good: paid && refund !== 'coming',
    },
  ];
  return (
    <View
      style={{
        flexDirection: 'row',
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      {cells.map((c, i) => (
        <View
          key={c.label}
          accessible
          accessibilityLabel={`${c.label}: ${c.value}`}
          style={{
            flex: 1,
            flexDirection: 'row',
            gap: 6,
            padding: theme.space[3],
            borderLeftWidth: i ? 1 : 0,
            borderLeftColor: theme.colors.line,
          }}
        >
          <c.icon size={18} color={theme.colors.inkMuted} style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color="inkMuted" numberOfLines={1}>
              {c.label}
            </Text>
            <Text
              variant="caption"
              numberOfLines={2}
              style={{
                fontFamily: 'HindMadurai_600SemiBold',
                color: c.good ? theme.colors.sage : theme.colors.ink,
              }}
            >
              {c.value}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Horizontal progress: placed → accepted → preparing → ready/on the way → done. */
function Stepper({
  steps,
  mode,
}: {
  steps: ReturnType<typeof orderSteps>;
  mode: 'pickup' | 'local_delivery';
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    pulse.value = withSequence(
      withTiming(1.25, { duration: 600 }),
      withTiming(1, { duration: 600 }),
    );
    const id = setInterval(() => {
      pulse.value = withSequence(
        withTiming(1.25, { duration: 600 }),
        withTiming(1, { duration: 600 }),
      );
    }, 1600);
    return () => clearInterval(id);
  }, [pulse, reduced]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  void mode;
  return (
    <View style={{ flexDirection: 'row' }}>
      {steps.map((s, i) => {
        const done = s.state === 'done';
        const current = s.state === 'current';
        const bad = s.key === 'cancelled';
        const color = bad
          ? theme.colors.critical
          : done || current
            ? theme.colors.sage
            : theme.colors.taupe;
        return (
          <View
            key={s.key}
            accessible
            accessibilityLabel={`${t(`v.track.${s.key}`)}${done ? `, ${t('v.order.stepDone')}` : current ? `, ${t('v.order.stepNow')}` : ''}`}
            style={{ flex: 1, alignItems: 'center', gap: 4 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
              <View
                style={{
                  flex: 1,
                  height: 2,
                  backgroundColor:
                    i === 0
                      ? 'transparent'
                      : done || current
                        ? theme.colors.sage
                        : theme.colors.line,
                }}
              />
              <Animated.View
                style={[
                  {
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: done ? color : theme.colors.surfaceRaised,
                    borderWidth: 2,
                    borderColor: color,
                  },
                  current && !bad ? ring : null,
                ]}
              >
                {done ? (
                  <Check size={14} strokeWidth={3} color="#fff" />
                ) : current ? (
                  <View
                    style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }}
                  />
                ) : null}
              </Animated.View>
              <View
                style={{
                  flex: 1,
                  height: 2,
                  backgroundColor:
                    i === steps.length - 1
                      ? 'transparent'
                      : done
                        ? theme.colors.sage
                        : theme.colors.line,
                }}
              />
            </View>
            <Text
              variant="caption"
              numberOfLines={2}
              maxFontSizeMultiplier={1.3}
              style={{
                textAlign: 'center',
                lineHeight: 14,
                fontSize: 11,
                color: current ? theme.colors.brand : theme.colors.inkMuted,
                fontFamily: current ? 'HindMadurai_600SemiBold' : undefined,
              }}
            >
              {t(`v.track.${s.key}`)}
            </Text>
            {s.at ? (
              <Text variant="caption" color="inkMuted" style={{ fontSize: 10, lineHeight: 12 }}>
                {new Date(s.at).toLocaleTimeString(language === 'ta' ? 'ta-IN' : 'en-IN', {
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZone: 'Asia/Kolkata',
                })}
              </Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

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
    <Card style={{ gap: theme.space[3] }}>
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
    </Card>
  );
}
