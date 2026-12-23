import { formatPaise, type SellerOrderView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Check, MessageCircle } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';
import { ChoiceSheet } from '../../../src/components/ChoiceSheet';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  OfflineBanner,
} from '../../../src/components/States';
import { Screen } from '../../../src/components/Screen';
import { ScreenHeader } from '../../../src/components/ScreenHeader';
import { TextField } from '../../../src/components/TextField';
import {
  attemptsLeft,
  type SellerAction,
  useSellerAction,
  useSellerOrder,
} from '../../../src/features/fulfilment/api';
import { AgreedCard } from '../../../src/features/customise/parts';
import { slotPassed } from '../../../src/features/fulfilment/format';
import { NoteCard, OrderTimeline, useSlotText } from '../../../src/features/fulfilment/parts';
import { MoneyRow, OrderStatusPill } from '../../../src/features/orders/parts';
import { pieces } from '../../../src/features/orders/pieces';
import { ApiRequestError } from '../../../src/lib/api';
import { errorMessage } from '../../../src/lib/errors';
import { useSession } from '../../../src/store/session';

const REASONS = ['out_of_stock', 'cannot_make_in_time', 'shop_closed', 'other'] as const;
const CANCEL_REASONS = ['out_of_stock', 'damaged', 'cannot_make_in_time', 'other'] as const;

/** One order, for the maker: accept or reject, then the next step, then the buyer's code. */
export default function SellerOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const query = useSellerOrder(id);
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;
  return (
    <Screen edges={['top', 'bottom']}>
      <ScreenHeader
        title={query.data ? t('order.title', { code: query.data.code }) : t('sellerOrders.title')}
      />
      <OfflineBanner />
      {gone ? (
        <EmptyState title={t('order.notFound')} body={t('order.notFoundBody')} />
      ) : query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (
        <Details order={query.data} />
      )}
    </Screen>
  );
}

function Details({ order }: { order: SellerOrderView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const slotText = useSlotText();
  const act = useSellerAction(order.id);
  const [code, setCode] = useState('');
  const run = (a: SellerAction) =>
    act.mutate(a, {
      onSuccess: () => {
        if (a.action === 'complete') setCode('');
      },
    });
  const left = attemptsLeft(act.error);
  const due = order.respondBy
    ? new Date(order.respondBy).toLocaleTimeString(lang === 'ta' ? 'ta-IN' : 'en-IN', {
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    : null;
  // A sheet, not an alert: Android alerts hide every button after the third, "Keep" included.
  const [asking, setAsking] = useState<'cancel' | 'reject' | null>(null);

  return (
    <View style={{ gap: theme.space[4] }}>
      <OrderStatusPill status={order.status} seller />
      {order.groupOrderId ? (
        <Button
          variant="tonal"
          label={t('group.maker.openGroup')}
          onPress={() => router.push(`/shop/group/${order.groupOrderId}` as never)}
        />
      ) : null}
      {due ? (
        <NoteCard
          title={t('sellerOrders.replyBy', { time: due })}
          body={t('sellerOrder.replyBody')}
        />
      ) : null}
      {slotPassed({ status: order.status, pickupSlot: order.pickupSlot }) ? (
        <NoteCard title={t('fulfil.slotPassed')} body={t('fulfil.slotPassedBodySeller')} />
      ) : null}

      <View style={{ gap: theme.space[1] }}>
        <Text variant="label" color="inkMuted">
          {t(`checkout.modes.${order.fulfilmentMode}`)}
        </Text>
        {order.fulfilmentMode === 'pickup' ? (
          <Text variant="heading">
            {order.pickupSlot ? slotText(order.pickupSlot) : t('checkout.modes.pickup')}
          </Text>
        ) : order.address ? (
          <Text>
            {[
              order.address.name,
              order.address.phone,
              order.address.line1,
              order.address.line2,
              order.address.landmark,
              `${order.address.city} ${order.address.pincode}`,
            ]
              .filter(Boolean)
              .join(', ')}
          </Text>
        ) : order.gift && !order.gift.confirmed ? (
          <Text>{t('gift.maker.waiting', { name: order.gift.recipientName })}</Text>
        ) : (
          <Text>
            {t('sellerOrder.addressAfterAccept', { pincode: order.deliveryPincode ?? '' })}
          </Text>
        )}
        {order.gift ? (
          <Text variant="caption" color="inkMuted">
            {order.gift.deliverySlot
              ? t('gift.maker.deliverAt', {
                  name: order.gift.recipientName,
                  slot: slotText(order.gift.deliverySlot),
                })
              : t('gift.maker.note')}
          </Text>
        ) : null}
      </View>

      <View style={{ gap: theme.space[2] }}>
        {order.items.map((i) => (
          <View
            key={i.variantId}
            style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}
          >
            <Text style={{ flex: 1, minWidth: 160 }}>
              {pieces(i)} ×{' '}
              {(lang === 'ta' ? i.titleTa || i.title : i.title) +
                (i.variantLabel && !i.customisation ? ` (${i.variantLabel})` : '')}
            </Text>
            <Text variant="label">{formatPaise(i.lineTotalPaise)}</Text>
          </View>
        ))}
        <MoneyRow label={t('checkout.deliveryFee')} paise={order.deliveryFeePaise} />
        <MoneyRow label={t('checkout.total')} paise={order.totalPaise} strong />
      </View>

      {order.items.map((i) => {
        const agreed = i.customisation;
        return agreed ? (
          <AgreedCard
            key={i.id}
            agreed={agreed}
            onOpen={() => router.push(`/shop/customisation/${agreed.requestId}` as never)}
          />
        ) : null;
      })}

      {act.isError && left === null ? (
        <Text color="critical" accessibilityLiveRegion="polite">
          {errorMessage(act.error, t)}
        </Text>
      ) : null}

      {order.status === 'in_dispute' ? (
        <Button
          variant="secondary"
          label={t('v.trust.dispute.viewSeller')}
          icon={<AlertTriangle size={18} color={theme.colors.brand} />}
          onPress={() =>
            router.push({
              pathname: '/dispute/[id]',
              params: { id: order.id, as: 'seller' },
            } as never)
          }
        />
      ) : null}

      {order.actions.includes('accept') ? (
        <View style={{ gap: theme.space[2] }}>
          <Button
            label={t('sellerOrder.accept')}
            icon={<Check size={20} strokeWidth={2} color={theme.colors.onMarigold} />}
            loading={act.isPending && act.variables?.action === 'accept'}
            disabled={act.isPending}
            onPress={() => run({ action: 'accept' })}
          />
          <Button
            variant="secondary"
            label={t('sellerOrder.reject')}
            disabled={act.isPending}
            loading={act.isPending && act.variables?.action === 'reject'}
            onPress={() => setAsking('reject')}
          />
        </View>
      ) : null}
      {order.actions.includes('preparing') ? (
        <Button
          label={t('sellerOrder.preparing')}
          loading={act.isPending}
          onPress={() => run({ action: 'preparing' })}
        />
      ) : null}
      {order.actions.includes('ready') ? (
        <Button
          label={t(
            order.fulfilmentMode === 'pickup' ? 'sellerOrder.ready' : 'sellerOrder.outForDelivery',
          )}
          loading={act.isPending}
          onPress={() => run({ action: 'ready' })}
        />
      ) : null}
      {order.actions.includes('complete') ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="heading" accessibilityRole="header">
            {t('sellerOrder.codeTitle')}
          </Text>
          <Text color="inkMuted">{t('sellerOrder.codeBody')}</Text>
          <TextField
            label={t('sellerOrder.codeLabel')}
            value={code}
            onChangeText={(v) => {
              const next = v.replace(/\D/g, '').slice(0, 6);
              // A new code clears the last "doesn't match" message.
              if (act.isError) act.reset();
              setCode(next);
              // The number pad has no Done key and covers the button: close it once complete.
              if (next.length === 6) Keyboard.dismiss();
            }}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="off"
            textContentType="oneTimeCode"
            error={left !== null ? t('sellerOrder.codeWrong', { count: left }) : null}
          />
          <Button
            label={t('sellerOrder.complete')}
            disabled={code.length !== 6 || act.isPending}
            loading={act.isPending}
            onPress={() => run({ action: 'complete', code })}
          />
        </View>
      ) : null}

      {order.actions.includes('cancel') ? (
        <Button
          variant="secondary"
          label={t('sellerOrder.cancel')}
          disabled={act.isPending}
          loading={act.isPending && act.variables?.action === 'cancel'}
          onPress={() => setAsking('cancel')}
        />
      ) : null}

      <OrderTimeline
        order={order}
        makerName={null}
        slotLabel={order.pickupSlot ? slotText(order.pickupSlot) : null}
      />
      <Button
        variant="secondary"
        label={t('chat.openBuyer')}
        icon={<MessageCircle size={20} strokeWidth={2} color={theme.colors.ink} />}
        onPress={() => router.push(`/chat/${order.id}` as never)}
      />
      {asking === 'cancel' ? (
        <ChoiceSheet
          title={t('sellerOrder.cancelTitle')}
          body={t('sellerOrder.cancelBody')}
          choices={CANCEL_REASONS.map((reason) => ({
            label: t(`sellerOrder.cancelReasons.${reason}`),
            onPress: () => run({ action: 'cancel', reason }),
          }))}
          closeLabel={t('sellerOrder.keep')}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {asking === 'reject' ? (
        <ChoiceSheet
          title={t('sellerOrder.rejectTitle')}
          body={t('sellerOrder.rejectBody')}
          choices={REASONS.map((reason) => ({
            label: t(`sellerOrder.reasons.${reason}`),
            onPress: () => run({ action: 'reject', reason }),
          }))}
          closeLabel={t('sellerOrder.keep')}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </View>
  );
}
