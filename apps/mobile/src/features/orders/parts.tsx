import { formatPaise, type OrderStatus } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { Minus, Plus, ShoppingBag } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, View } from 'react-native';
import Animated from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { toast } from '../../components/Toast';
import { IconButton, usePop } from '../../components/varor';
import { track } from '../../lib/analytics';
import { errorMessage } from '../../lib/errors';
import { openSignedIn } from '../auth/afterSignIn';
import { otherSellerOf, useBagCount, useCart, useCheckoutEnabled, useSetCartItem } from './api';

/** Bag icon with a count, for headers and (with `overlay`) on photos. */
export function BagButton({ overlay }: { overlay?: boolean } = {}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useCheckoutEnabled();
  const count = useBagCount();
  const bag = usePop();
  // Something went in: the bag gives a small jump, so it is clear where it went.
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) bag.pop();
    before.current = count;
  }, [count, bag]);
  if (!enabled) return null;
  return (
    <IconButton
      overlay={overlay}
      badge={count}
      label={count > 0 ? t('bag.openWithCount', { count }) : t('bag.open')}
      icon={
        <Animated.View style={bag.style}>
          <ShoppingBag size={overlay ? 21 : 24} strokeWidth={1.9} color={theme.colors.ink} />
        </Animated.View>
      }
      onPress={() => openSignedIn('/bag', 'buy')}
    />
  );
}

/** Minus, how many, plus. `min` 0 (the bag) takes the item out; the product page starts at 1. */
export function QuantityStepper({
  value,
  min = 0,
  max,
  onChange,
  label,
  busy,
}: {
  value: number;
  min?: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const button = (icon: React.ReactNode, a11y: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled }}
      disabled={disabled || busy}
      onPress={() => onChange(next)}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      {icon}
    </Pressable>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.taupe,
        backgroundColor: theme.colors.surfaceRaised,
      }}
      accessibilityLabel={t('bag.quantityOf', { title: label, count: value })}
    >
      {button(
        <Minus size={18} strokeWidth={2.2} color={theme.colors.ink} />,
        t('bag.less'),
        value - 1,
        value <= min,
      )}
      <Text variant="heading" style={{ minWidth: 26, textAlign: 'center' }}>
        {String(value)}
      </Text>
      {button(
        <Plus size={18} strokeWidth={2.2} color={theme.colors.ink} />,
        t('bag.more'),
        value + 1,
        value >= max,
      )}
    </View>
  );
}

/** The maker's words for where an order is: "New", "Cancelled by the buyer". */
export const sellerStatusText = (status: OrderStatus, t: TFunction): string =>
  ['placed', 'cancelled_by_buyer', 'cancelled_by_seller'].includes(status)
    ? t(`sellerOrderStatus.${status}`)
    : t(`orderStatus.${status}`);

/**
 * Where an order is. Red only for the end states, moss for good news. `seller`: the maker's
 * wording ("Cancelled by the buyer", "New").
 */
export function OrderStatusPill({ status, seller }: { status: OrderStatus; seller?: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const tone =
    status === 'completed'
      ? { bg: theme.colors.sageSoft, fg: 'sage' as const }
      : [
            'expired',
            'cancelled_by_buyer',
            'cancelled_by_seller',
            'refunded',
            'partially_refunded',
          ].includes(status)
        ? { bg: theme.colors.coralSoft, fg: 'critical' as const }
        : status === 'awaiting_payment'
          ? { bg: theme.colors.surfaceWarm, fg: 'goldText' as const }
          : { bg: theme.colors.midnightSoft, fg: 'midnight' as const };
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: theme.space[2],
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: tone.bg,
      }}
    >
      <Text variant="caption" weight={600} color={tone.fg} numberOfLines={1}>
        {seller ? sellerStatusText(status, t) : t(`orderStatus.${status}`)}
      </Text>
    </View>
  );
}

export function MoneyRow({
  label,
  paise,
  strong,
}: {
  label: string;
  paise: number;
  strong?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: theme.space[2],
        flexWrap: 'wrap',
      }}
      accessible
      accessibilityLabel={`${label}, ${formatPaise(paise)}`}
    >
      <Text variant={strong ? 'heading' : 'body'} color={strong ? 'ink' : 'inkMuted'}>
        {label}
      </Text>
      <Text variant={strong ? 'price' : 'label'}>{formatPaise(paise)}</Text>
    </View>
  );
}

/**
 * "Add" on a product tile, only shown when there is nothing to choose first. Asks the same
 * "another maker" question as the product page.
 */
export function useQuickAdd() {
  const { t } = useTranslation();
  const setItem = useSetCartItem();
  const cart = useCart();
  const add = (productId: string, variantId: string, replaceCart = false) =>
    setItem.mutate(
      {
        variantId,
        // The API sets the quantity; adding again means one more.
        quantity: replaceCart
          ? 1
          : (cart.data?.lines.find((l) => l.variantId === variantId)?.quantity ?? 0) + 1,
        replaceCart,
      },
      {
        onSuccess: () => {
          track('cart_item_added', { product_id: productId, quantity: 1 });
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined,
          );
          toast(t('bag.added'), {
            action: { label: t('bag.view'), onPress: () => router.push('/bag') },
          });
        },
        onError: (err) => {
          const other = otherSellerOf(err);
          if (other) {
            Alert.alert(
              t('bag.otherMakerTitle'),
              t('bag.otherMakerBody', { name: other.businessName }),
              [
                { text: t('bag.keepBag'), style: 'cancel' },
                {
                  text: t('bag.startNew'),
                  style: 'destructive',
                  onPress: () => add(productId, variantId, true),
                },
              ],
            );
          } else {
            Alert.alert(t('bag.addFailed'), errorMessage(err, t));
          }
        },
      },
    );
  return { add, pending: setItem.isPending ? setItem.variables?.variantId : null };
}
