import { formatPaise, type SellerOrderView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Check, MessageCircle } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, View } from 'react-native';
import { ChoiceSheet } from '../../../src/components/ChoiceSheet';
import { SimplePage } from '../../../src/components/SimplePage';
import { EmptyState, ErrorState, OfflineBanner } from '../../../src/components/States';
import { TextField } from '../../../src/components/TextField';
import { Block, IconButton, Skeleton } from '../../../src/components/varor';
import { XImage } from '../../../src/components/XImage';
import { AgreedCard } from '../../../src/features/customise/parts';
import {
  attemptsLeft,
  type SellerAction,
  useSellerAction,
  useSellerOrder,
} from '../../../src/features/fulfilment/api';
import { slotPassed } from '../../../src/features/fulfilment/format';
import { NoteCard, OrderTimeline, useSlotText } from '../../../src/features/fulfilment/parts';
import { Bill } from '../../../src/features/orders/Bill';
import { sellerStatusText } from '../../../src/features/orders/parts';
import { pieces } from '../../../src/features/orders/pieces';
import { useReplyBy } from '../../../src/features/shop/SellerOrderRow';
import { ApiRequestError } from '../../../src/lib/api';
import { errorMessage } from '../../../src/lib/errors';
import { useSession } from '../../../src/store/session';
import { whileOrdering } from '../../../src/features/orders/OrderingGate';

const REASONS = ['out_of_stock', 'cannot_make_in_time', 'shop_closed', 'other'] as const;
const CANCEL_REASONS = ['out_of_stock', 'damaged', 'cannot_make_in_time', 'other'] as const;

/** One order, for the maker: accept or reject, then the next step, then the buyer's code. */
function SellerOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const query = useSellerOrder(id);
  const gone = query.error instanceof ApiRequestError && query.error.status === 404;
  if (query.data && !gone) return <Details order={query.data} />;
  return (
    <SimplePage title={t('sellerOrders.title')} flush>
      <OfflineBanner />
      {gone ? (
        <EmptyState art="orders" title={t('order.notFound')} body={t('order.notFoundBody')} />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (
        <Block>
          <Skeleton height={56} />
          <Skeleton height={120} />
          <Skeleton height={120} />
        </Block>
      )}
    </SimplePage>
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
  const due = useReplyBy()(order.respondBy);
  // A sheet, not an alert: Android alerts hide every button after the third, "Keep" included.
  const [asking, setAsking] = useState<'cancel' | 'reject' | null>(null);

  const can = (a: SellerAction['action']) => order.actions.includes(a);
  const next = can('accept') ? (
    <>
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
    </>
  ) : can('preparing') ? (
    <Button
      label={t('sellerOrder.preparing')}
      loading={act.isPending}
      onPress={() => run({ action: 'preparing' })}
    />
  ) : can('ready') ? (
    <Button
      label={t(
        order.fulfilmentMode === 'pickup' ? 'sellerOrder.ready' : 'sellerOrder.outForDelivery',
      )}
      loading={act.isPending}
      onPress={() => run({ action: 'ready' })}
    />
  ) : null;
  const failed = act.isError && left === null ? errorMessage(act.error, t) : null;

  return (
    <SimplePage
      title={t('order.title', { code: order.code })}
      flush
      right={
        <IconButton
          label={t('chat.openBuyer')}
          icon={<MessageCircle size={23} color={theme.colors.ink} />}
          onPress={() => router.push(`/chat/${order.id}` as never)}
        />
      }
      footer={
        next ? (
          <>
            {failed ? (
              <Text variant="label" color="critical" accessibilityLiveRegion="polite">
                {failed}
              </Text>
            ) : null}
            {next}
          </>
        ) : undefined
      }
    >
      <OfflineBanner />
      <Block style={{ gap: theme.space[2] }}>
        <Text variant="display" accessibilityRole="header">
          {sellerStatusText(order.status, t)}
        </Text>
        {due ? (
          <>
            <Text weight={600} color="critical">
              {t('sellerOrders.replyBy', { time: due })}
            </Text>
            <Text color="inkMuted">{t('sellerOrder.replyBody')}</Text>
          </>
        ) : null}
        {order.groupOrderId ? (
          <Button
            variant="tonal"
            label={t('group.maker.openGroup')}
            onPress={() => router.push(`/shop/group/${order.groupOrderId}` as never)}
          />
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
        {failed && !next ? (
          <Text color="critical" accessibilityLiveRegion="polite">
            {failed}
          </Text>
        ) : null}
      </Block>
      {slotPassed({ status: order.status, pickupSlot: order.pickupSlot }) ? (
        <NoteCard title={t('fulfil.slotPassed')} body={t('fulfil.slotPassedBodySeller')} />
      ) : null}

      {can('complete') ? (
        <Block>
          <Text variant="title" accessibilityRole="header">
            {t('sellerOrder.codeTitle')}
          </Text>
          <Text color="inkMuted">{t('sellerOrder.codeBody')}</Text>
          <TextField
            label={t('sellerOrder.codeLabel')}
            value={code}
            onChangeText={(v) => {
              const digits = v.replace(/\D/g, '').slice(0, 6);
              // A new code clears the last "doesn't match" message.
              if (act.isError) act.reset();
              setCode(digits);
              // The number pad has no Done key and covers the button: close it once complete.
              if (digits.length === 6) Keyboard.dismiss();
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
        </Block>
      ) : null}

      <Block style={{ gap: theme.space[1] }}>
        <Text variant="title" accessibilityRole="header">
          {t(`sellerOrder.modes.${order.fulfilmentMode}`)}
        </Text>
        {order.fulfilmentMode === 'pickup' ? (
          order.pickupSlot ? (
            <Text>{slotText(order.pickupSlot)}</Text>
          ) : null
        ) : order.address ? (
          <>
            <Text weight={600}>{order.address.name}</Text>
            <Text>
              {[
                order.address.line1,
                order.address.line2,
                order.address.landmark,
                `${order.address.city} ${order.address.pincode}`,
              ]
                .filter(Boolean)
                .join(', ')}
            </Text>
            <Text color="inkMuted" selectable>
              {order.address.phone}
            </Text>
          </>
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
      </Block>

      <Block>
        <Text variant="title" accessibilityRole="header">
          {t('sellerOrder.toMake')}
        </Text>
        {order.items.map((i) => (
          <View
            key={i.variantId}
            accessible
            style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
          >
            <View style={{ width: 64 }}>
              <XImage
                image={i.photo ?? null}
                aspectRatio={1}
                borderRadius={theme.radius.sm}
                accessibilityLabel=""
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text weight={600}>{lang === 'ta' ? i.titleTa || i.title : i.title}</Text>
              {i.variantLabel && !i.customisation ? (
                <Text variant="caption" color="inkMuted">
                  {i.variantLabel}
                </Text>
              ) : null}
              <Text>{`× ${pieces(i)}`}</Text>
            </View>
            <Text>{formatPaise(i.lineTotalPaise)}</Text>
          </View>
        ))}
        <Bill
          rows={[{ label: t('checkout.deliveryFee'), value: formatPaise(order.deliveryFeePaise) }]}
          total={{ label: t('checkout.total'), value: formatPaise(order.totalPaise) }}
        />
      </Block>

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

      <Block>
        <OrderTimeline
          order={order}
          makerName={null}
          slotLabel={order.pickupSlot ? slotText(order.pickupSlot) : null}
        />
      </Block>
      {can('cancel') ? (
        <View style={{ padding: theme.space[4] }}>
          <Button
            variant="secondary"
            label={t('sellerOrder.cancel')}
            disabled={act.isPending}
            loading={act.isPending && act.variables?.action === 'cancel'}
            onPress={() => setAsking('cancel')}
          />
        </View>
      ) : null}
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
    </SimplePage>
  );
}

export default whileOrdering(SellerOrderScreen, { maker: true });
