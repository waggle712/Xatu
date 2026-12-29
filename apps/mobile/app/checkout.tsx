import { formatPaise, type OrderMode } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Bike, Gift, Lock, Plus, Store } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../src/components/BottomBar';
import { OptionRow } from '../src/components/OptionRow';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import { Steps } from '../src/components/Steps';
import { KeyboardRoom } from '../src/components/KeyboardRoom';
import { Block, BrandHeader, SectionTitle, Skeleton } from '../src/components/varor';
import { XImage } from '../src/components/XImage';
import { useServerFlag } from '../src/features/flags/api';
import { SlotPicker, useSlotText } from '../src/features/fulfilment/parts';
import { useActiveGroup } from '../src/features/groups/api';
import { type GiftDraft, GiftForm, validPhone } from '../src/features/gifts/GiftForm';
import { useVoiceNote } from '../src/features/media/useVoiceNote';
import {
  useAddresses,
  useCart,
  useCheckoutEnabled,
  usePlaceOrder,
} from '../src/features/orders/api';
import { Bill } from '../src/features/orders/Bill';
import { track } from '../src/lib/analytics';
import { ApiRequestError, NetworkError } from '../src/lib/api';
import { errorMessage } from '../src/lib/errors';

/**
 * Checkout: how to get it (pickup slot or local delivery to an address), the server's totals,
 * then "Pay and place order" — the order is created and the payment sheet opens straight away.
 * Payment is confirmed only by the server. No "money held" copy until Protected Pay is confirmed.
 */
export default function CheckoutScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useCheckoutEnabled();
  const cart = useCart();
  const addresses = useAddresses();
  const place = usePlaceOrder();
  const [mode, setMode] = useState<OrderMode | null>(null);
  const [addressId, setAddressId] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  // Gift in Trichy (prompt 28).
  const giftsOn = useServerFlag('gifts');
  const [asGift, setAsGift] = useState(false);
  const [gift, setGift] = useState<GiftDraft>({
    recipientName: '',
    recipientPhone: '',
    cardText: '',
  });
  const voice = useVoiceNote('gift_voice_note');
  // Order Together (prompt 29): shopping for a group at this maker.
  const groupsOn = useServerFlag('group_orders');
  const activeGroup = useActiveGroup((s) => s.group);
  const setActiveGroup = useActiveGroup((s) => s.set);
  const slotText = useSlotText();

  const options = cart.data?.options ?? [];
  const slots = cart.data?.pickupSlots ?? [];
  useEffect(() => {
    if (slot && !slots.some((s) => s.start === slot)) setSlot(null);
  }, [slot, slots]);
  useEffect(() => {
    if (!mode && options.length > 0) setMode(options[0]!.mode);
  }, [mode, options]);
  useEffect(() => {
    if (!addressId && addresses.data?.length) {
      setAddressId((addresses.data.find((a) => a.isDefault) ?? addresses.data[0]!).id);
    }
  }, [addressId, addresses.data]);

  const shell = (body: React.ReactNode) => (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={t('checkout.title')} />
      </View>
      {body}
    </SafeAreaView>
  );
  const empty = (
    <EmptyState
      art="bag"
      title={t('bag.empty')}
      body={t('bag.emptyBody')}
      action={<Button label={t('social.browse')} onPress={() => router.navigate('/home')} />}
    />
  );
  if (!enabled) return shell(empty);
  if (cart.isPending)
    return shell(
      <Block>
        <Skeleton height={48} />
        <Skeleton height={120} />
        <Skeleton height={160} />
      </Block>,
    );
  if (cart.isError)
    return shell(
      <ErrorState message={errorMessage(cart.error, t)} onRetry={() => void cart.refetch()} />,
    );
  if (!cart.data || cart.data.lines.length === 0 || options.length === 0) return shell(empty);

  const group =
    groupsOn &&
    activeGroup &&
    activeGroup.shopHandle === cart.data.seller?.handle &&
    options.some((o) => o.mode === 'pickup')
      ? activeGroup
      : null;
  const chosen = group
    ? options.find((o) => o.mode === 'pickup')!
    : (options.find((o) => o.mode === mode) ?? options[0]!);
  const canGift = giftsOn && !group && chosen.mode === 'local_delivery';
  const isGift = canGift && asGift;
  const needsAddress = chosen.mode === 'local_delivery' && !isGift;
  const needsSlot = chosen.mode === 'pickup' && !group;
  const giftReady =
    gift.recipientName.trim().length > 0 &&
    validPhone(gift.recipientPhone) &&
    (gift.cardText.trim().length > 0 || !!voice.mediaId) &&
    !voice.recording &&
    !['uploading', 'processing'].includes(voice.upload.step);
  const ready = group ? true : isGift ? giftReady : needsAddress ? !!addressId : !!slot;
  const count = cart.data.lines.reduce((n, l) => n + l.quantity, 0);

  const submit = () =>
    place.mutate(
      {
        fulfilmentMode: chosen.mode,
        ...(needsAddress && addressId ? { addressId } : {}),
        ...(isGift
          ? {
              gift: {
                recipientName: gift.recipientName.trim(),
                recipientPhone: gift.recipientPhone,
                ...(gift.cardText.trim() ? { cardText: gift.cardText.trim() } : {}),
                ...(voice.mediaId ? { voiceNoteId: voice.mediaId } : {}),
              },
            }
          : {}),
        ...(needsSlot && slot ? { pickupSlotStart: slot } : {}),
        ...(group ? { pickupSlotStart: group.slot.start, groupOrderId: group.id } : {}),
        expectedTotalPaise: chosen.totalPaise,
      },
      {
        // The order page opens the payment sheet at once and shows the success screen once the
        // server confirms the payment.
        onSuccess: (order) => {
          if (group) setActiveGroup(null);
          router.replace(`/order/${order.id}?pay=1` as never);
        },
        onError: (err) => {
          const reason =
            err instanceof NetworkError
              ? 'network'
              : err instanceof ApiRequestError &&
                  [
                    'out_of_stock',
                    'price_changed',
                    'cart_has_problems',
                    'shop_not_accepting',
                    'pickup_slot_unavailable',
                  ].includes(err.code)
                ? (err.code as 'out_of_stock')
                : 'other';
          track('order_failed', { reason });
        },
      },
    );

  const shopPlace = [cart.data.seller?.areaName, cart.data.seller?.city].filter(Boolean).join(', ');
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={t('checkout.title')} />
      </View>
      <KeyboardRoom scrolls>
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: theme.space[2], paddingBottom: theme.space[6] }}
        >
          <View style={{ paddingHorizontal: theme.space[4], paddingBottom: theme.space[2] }}>
            <Steps current={1} />
          </View>
          <OfflineBanner />

          {group ? (
            <Section title={t('group.title')}>
              <View style={{ gap: theme.space[1] }}>
                <Text variant="heading">{group.title ?? t('group.title')}</Text>
                <Text>{t('group.pickupAt', { slot: slotText(group.slot) })}</Text>
                <Text variant="caption" color="inkMuted">
                  {t('group.checkoutNote')}
                </Text>
              </View>
              <Button
                variant="tonal"
                label={t('group.orderAlone')}
                onPress={() => setActiveGroup(null)}
              />
            </Section>
          ) : (
            <Section title={t('checkout.how')}>
              <View style={{ gap: theme.space[2] }} accessibilityRole="radiogroup">
                {options.map((o) => {
                  const Icon = o.mode === 'pickup' ? Store : Bike;
                  const fee =
                    o.deliveryFeePaise > 0 ? formatPaise(o.deliveryFeePaise) : t('checkout.free');
                  const name = t(`checkout.modes.${o.mode}`);
                  return (
                    <OptionRow
                      key={o.mode}
                      icon={<Icon size={22} color={theme.colors.brand} />}
                      title={name}
                      body={
                        o.mode === 'pickup'
                          ? t('checkout.pickupHint', { place: shopPlace })
                          : t('checkout.deliveryHint')
                      }
                      value={fee}
                      selected={o.mode === chosen.mode}
                      accessibilityLabel={`${name}, ${fee}`}
                      onPress={() => setMode(o.mode)}
                    />
                  );
                })}
              </View>
            </Section>
          )}

          {needsSlot ? (
            <Section title={t('fulfil.pickWhen')}>
              <SlotPicker slots={slots} value={slot} onChange={setSlot} />
            </Section>
          ) : null}

          {needsAddress ? (
            <Section title={t('checkout.deliverTo')}>
              {addresses.isPending ? (
                <Skeleton height={90} />
              ) : addresses.isError ? (
                <ErrorState
                  message={errorMessage(addresses.error, t)}
                  onRetry={() => void addresses.refetch()}
                />
              ) : (
                <View style={{ gap: theme.space[2] }} accessibilityRole="radiogroup">
                  {(addresses.data ?? []).map((a) => {
                    const lines = [a.line1, a.line2, a.landmark, `${a.city} ${a.pincode}`]
                      .filter(Boolean)
                      .join(', ');
                    return (
                      <OptionRow
                        key={a.id}
                        title={a.name}
                        body={`${lines}\n${a.phone}`}
                        selected={a.id === addressId}
                        accessibilityLabel={`${a.name}, ${lines}`}
                        onPress={() => setAddressId(a.id)}
                      />
                    );
                  })}
                </View>
              )}
              <Button
                variant={addresses.data?.length ? 'tonal' : 'secondary'}
                label={t('checkout.addAddress')}
                icon={<Plus size={20} color={theme.colors.brand} />}
                onPress={() => router.push('/address-new')}
              />
            </Section>
          ) : null}

          {canGift ? (
            <Section title={t('gift.title')}>
              <OptionRow
                role="switch"
                icon={<Gift size={22} color={theme.colors.brand} />}
                title={t('gift.toggle')}
                selected={asGift}
                onPress={() => setAsGift(!asGift)}
              />
              {asGift ? <GiftForm draft={gift} onChange={setGift} voice={voice} /> : null}
            </Section>
          ) : null}

          <Section title={t('v.summary.title')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
              {cart.data.lines.slice(0, 4).map((l) => (
                <View key={l.variantId} style={{ width: 52 }}>
                  <XImage image={l.photo} aspectRatio={1} accessibilityLabel={l.title ?? ''} />
                </View>
              ))}
              <Text variant="label" style={{ flex: 1, paddingLeft: theme.space[1] }}>
                {t('v.checkout.itemsFrom', { count, name: cart.data.seller?.businessName ?? '' })}
              </Text>
            </View>
            <Bill
              rows={[
                {
                  label: t('v.summary.items', { count }),
                  value: formatPaise(cart.data.subtotalPaise),
                },
                {
                  label: t(`checkout.modes.${chosen.mode}`),
                  value:
                    chosen.deliveryFeePaise > 0
                      ? formatPaise(chosen.deliveryFeePaise)
                      : t('checkout.free'),
                },
              ]}
              total={{ label: t('v.summary.total'), value: formatPaise(chosen.totalPaise) }}
              note={t('bag.inclGst')}
            />
          </Section>

          <Section title={t('v.checkout.payment')}>
            <Text>{t('v.checkout.methods')}</Text>
            <Text variant="caption" color="inkMuted">
              {t('checkout.holdNote')}
            </Text>
          </Section>
        </ScrollView>
        <BottomBar>
          {place.isError ? (
            <Text variant="label" color="critical" accessibilityLiveRegion="polite">
              {errorMessage(place.error, t)}
            </Text>
          ) : !ready ? (
            <Text variant="label" weight={500} color="inkMuted">
              {isGift
                ? t('gift.fillFirst')
                : needsSlot
                  ? t('v.checkout.pickSlotFirst')
                  : t('v.checkout.addAddressFirst')}
            </Text>
          ) : null}
          <Button
            label={t('v.checkout.payPlace', { amount: formatPaise(chosen.totalPaise) })}
            icon={<Lock size={18} color={theme.colors.onMarigold} />}
            disabled={!ready}
            loading={place.isPending}
            onPress={submit}
          />
        </BottomBar>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Block>
      <SectionTitle title={title} />
      {children}
    </Block>
  );
}
