import { type Address, formatPaise, type OrderMode } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import {
  ArrowRight,
  Bike,
  Building2,
  CheckCircle2,
  Circle,
  CreditCard,
  Gift,
  Home,
  Lock,
  MapPin,
  Plus,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import { Steps } from '../src/components/Steps';
import { BrandHeader, Card, Divider, Skeleton } from '../src/components/varor';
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
  const insets = useSafeAreaInsets();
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
        <BrandHeader />
      </View>
      <View style={{ padding: theme.space[4], gap: theme.space[3] }}>{body}</View>
    </SafeAreaView>
  );
  if (!enabled) return shell(<EmptyState title={t('bag.empty')} body={t('bag.emptyBody')} />);
  if (cart.isPending)
    return shell(
      <>
        <Skeleton height={48} radius={24} />
        <Skeleton height={120} radius={20} />
        <Skeleton height={160} radius={20} />
      </>,
    );
  if (cart.isError)
    return shell(
      <ErrorState message={errorMessage(cart.error, t)} onRetry={() => void cart.refetch()} />,
    );
  if (!cart.data || cart.data.lines.length === 0 || options.length === 0)
    return shell(<EmptyState title={t('bag.empty')} body={t('bag.emptyBody')} />);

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

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 }}>
              <ShieldCheck size={16} color={theme.colors.brand} />
              <Text
                variant="caption"
                color="brand"
                numberOfLines={2}
                style={{ fontFamily: 'HindMadurai_600SemiBold', maxWidth: 84, lineHeight: 14 }}
              >
                {t('v.checkout.secure')}
              </Text>
            </View>
          }
        />
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: 120 + insets.bottom,
          gap: theme.space[6],
        }}
      >
        <Steps current={1} />
        <OfflineBanner />

        {group ? (
          <Section icon={<Users size={20} color={theme.colors.brand} />} title={t('group.title')}>
            <Card tone="sage" style={{ gap: theme.space[1] }}>
              <Text variant="heading">{group.title ?? t('group.title')}</Text>
              <Text>{t('group.pickupAt', { slot: slotText(group.slot) })}</Text>
              <Text variant="caption" color="inkMuted">
                {t('group.checkoutNote')}
              </Text>
            </Card>
            <Button
              variant="tonal"
              label={t('group.orderAlone')}
              onPress={() => setActiveGroup(null)}
            />
          </Section>
        ) : null}

        {group ? null : (
          <Section icon={<Store size={20} color={theme.colors.brand} />} title={t('checkout.how')}>
            <View
              style={{ flexDirection: 'row', gap: theme.space[3] }}
              accessibilityRole="radiogroup"
            >
              {options.map((o) => {
                const selected = o.mode === chosen.mode;
                const Icon = o.mode === 'pickup' ? Store : Bike;
                return (
                  <Pressable
                    key={o.mode}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${t(`checkout.modes.${o.mode}`)}, ${o.deliveryFeePaise > 0 ? formatPaise(o.deliveryFeePaise) : t('checkout.free')}`}
                    onPress={() => setMode(o.mode)}
                    style={{
                      flex: 1,
                      minHeight: 92,
                      padding: theme.space[3],
                      gap: 4,
                      borderRadius: theme.radius.md,
                      borderWidth: selected ? 1.5 : 1,
                      borderColor: selected ? theme.colors.brand : theme.colors.line,
                      backgroundColor: selected
                        ? theme.colors.sageSoft
                        : theme.colors.surfaceRaised,
                    }}
                  >
                    <View
                      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
                    >
                      <Icon size={20} color={theme.colors.brand} />
                      <Text variant="label" style={{ flex: 1 }}>
                        {t(`checkout.modes.${o.mode}`)}
                      </Text>
                      {selected ? <CheckCircle2 size={18} color={theme.colors.brand} /> : null}
                    </View>
                    <Text variant="caption" color="inkMuted" numberOfLines={2}>
                      {o.mode === 'pickup'
                        ? t('v.checkout.pickupShort')
                        : t('v.checkout.deliveryShort')}
                    </Text>
                    <Text variant="label" color="brand" style={{ marginTop: 'auto' }}>
                      {o.deliveryFeePaise > 0
                        ? formatPaise(o.deliveryFeePaise)
                        : t('checkout.free')}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>
        )}

        {needsSlot ? (
          <Section
            icon={<MapPin size={20} color={theme.colors.brand} />}
            title={t('fulfil.pickWhen')}
          >
            <Text variant="caption" color="inkMuted">
              {t('checkout.pickupHint', {
                place: [cart.data.seller?.areaName, cart.data.seller?.city]
                  .filter(Boolean)
                  .join(', '),
              })}
            </Text>
            <SlotPicker slots={slots} value={slot} onChange={setSlot} />
          </Section>
        ) : null}

        {canGift ? (
          <Section icon={<Gift size={20} color={theme.colors.brand} />} title={t('gift.title')}>
            <Pressable
              accessibilityRole="switch"
              accessibilityState={{ checked: asGift }}
              onPress={() => setAsGift(!asGift)}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[3],
                padding: theme.space[3],
                borderRadius: theme.radius.md,
                borderWidth: asGift ? 1.5 : 1,
                borderColor: asGift ? theme.colors.brand : theme.colors.line,
                backgroundColor: asGift ? theme.colors.sageSoft : theme.colors.surfaceRaised,
              }}
            >
              {asGift ? (
                <CheckCircle2 size={22} color={theme.colors.brand} />
              ) : (
                <Circle size={22} color={theme.colors.taupe} />
              )}
              <Text variant="label" style={{ flex: 1 }}>
                {t('gift.toggle')}
              </Text>
            </Pressable>
            {asGift ? <GiftForm draft={gift} onChange={setGift} voice={voice} /> : null}
          </Section>
        ) : null}

        {needsAddress ? (
          <Section
            icon={<MapPin size={20} color={theme.colors.brand} />}
            title={t('checkout.deliverTo')}
          >
            {addresses.isPending ? (
              <Skeleton height={90} radius={20} />
            ) : addresses.isError ? (
              <ErrorState
                message={errorMessage(addresses.error, t)}
                onRetry={() => void addresses.refetch()}
              />
            ) : (
              <View style={{ gap: theme.space[2] }} accessibilityRole="radiogroup">
                {(addresses.data ?? []).map((a, i) => (
                  <AddressOption
                    key={a.id}
                    address={a}
                    first={i === 0}
                    selected={a.id === addressId}
                    onPress={() => setAddressId(a.id)}
                  />
                ))}
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/address-new')}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[2],
                paddingHorizontal: theme.space[4],
                borderRadius: theme.radius.md,
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: theme.colors.brandFill,
              }}
            >
              <Plus size={20} color={theme.colors.brand} />
              <Text variant="label" color="brand">
                {t('checkout.addAddress')}
              </Text>
            </Pressable>
          </Section>
        ) : null}

        <Section title={t('v.summary.title')}>
          <Card style={{ gap: theme.space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
              {cart.data.lines.slice(0, 4).map((l) => (
                <View key={l.variantId} style={{ width: 52 }}>
                  <XImage
                    image={l.photo}
                    aspectRatio={1}
                    borderRadius={12}
                    accessibilityLabel={l.title ?? ''}
                  />
                </View>
              ))}
              <Text variant="label" style={{ flex: 1, textAlign: 'right' }}>
                {t('v.checkout.itemsFrom', { count, name: cart.data.seller?.businessName ?? '' })}
              </Text>
            </View>
            <Divider />
            <Row
              label={t('v.summary.items', { count })}
              value={formatPaise(cart.data.subtotalPaise)}
            />
            <Row
              label={t('checkout.deliveryFee')}
              value={
                chosen.deliveryFeePaise > 0
                  ? formatPaise(chosen.deliveryFeePaise)
                  : t('checkout.free')
              }
            />
            <Divider />
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'baseline',
              }}
            >
              <Text variant="heading">{t('v.summary.total')}</Text>
              <Text variant="display" style={{ fontSize: 26 }}>
                {formatPaise(chosen.totalPaise)}
              </Text>
            </View>
            <Text variant="caption" color="inkMuted">
              {t('bag.inclGst')}
            </Text>
          </Card>
        </Section>

        <Section
          icon={<Lock size={18} color={theme.colors.brand} />}
          title={t('v.checkout.payment')}
        >
          <Card style={{ gap: theme.space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
              <Smartphone size={22} color={theme.colors.brand} />
              <View style={{ flex: 1 }}>
                <Text variant="label">{t('v.pay.upi')}</Text>
                <Text variant="caption" color="inkMuted">
                  {t('v.checkout.upiFirst')}
                </Text>
              </View>
              <CheckCircle2 size={22} color={theme.colors.brand} />
            </View>
            <Divider />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
              <CreditCard size={20} color={theme.colors.inkMuted} />
              <Building2 size={20} color={theme.colors.inkMuted} />
              <Text variant="caption" color="inkMuted" style={{ flex: 1 }}>
                {t('v.checkout.otherMethods')}
              </Text>
            </View>
          </Card>
          <Text variant="caption" color="inkMuted">
            {t('checkout.holdNote')}
          </Text>
        </Section>
        {place.isError ? (
          <Text color="critical" accessibilityLiveRegion="polite">
            {errorMessage(place.error, t)}
          </Text>
        ) : null}
      </ScrollView>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          paddingHorizontal: theme.space[4],
          paddingTop: theme.space[3],
          paddingBottom: insets.bottom + theme.space[3],
          backgroundColor: theme.colors.surfaceRaised,
          borderTopWidth: 1,
          borderTopColor: theme.colors.line,
          gap: 4,
        }}
      >
        {!ready ? (
          <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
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
          trailingIcon={<ArrowRight size={22} color={theme.colors.onMarigold} />}
          disabled={!ready}
          loading={place.isPending}
          onPress={submit}
        />
      </View>
    </SafeAreaView>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        {icon}
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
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

function AddressOption({
  address,
  selected,
  first,
  onPress,
}: {
  address: Address;
  selected: boolean;
  first: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const lines = [
    address.line1,
    address.line2,
    address.landmark,
    `${address.city} – ${address.pincode}`,
  ]
    .filter(Boolean)
    .join(', ');
  const Icon = first ? Home : Building2;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${address.name}, ${lines}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        gap: theme.space[3],
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? theme.colors.brand : theme.colors.line,
        backgroundColor: selected ? theme.colors.sageSoft : theme.colors.surfaceRaised,
      }}
    >
      <Icon size={22} color={theme.colors.brand} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">{address.name}</Text>
        <Text variant="caption" color="inkMuted">
          {lines}
        </Text>
        <Text variant="caption" color="inkMuted">
          {address.phone}
        </Text>
      </View>
      {selected ? (
        <CheckCircle2 size={22} color={theme.colors.brand} />
      ) : (
        <Circle size={22} color={theme.colors.taupe} />
      )}
    </Pressable>
  );
}
