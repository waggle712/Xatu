import type { PublicProduct } from '@xatu/shared';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';
import { track } from '../../lib/analytics';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { askSignIn } from '../auth/afterSignIn';
import { useServerFlag } from '../flags/api';
import { otherSellerOf, useCart, useCheckoutEnabled, useSetCartItem } from './api';

/** Back on this page afterwards, with the option and quantity still chosen. */
export const signInToBuy = () => askSignIn({ reason: 'buy', button: 'buy' });

/**
 * Choosing an option and a quantity and putting it in the bag: one set of rules for the product
 * page and the quick view, so both say the same about stock, limits and the one-maker bag.
 */
export function useBuy(product: PublicProduct) {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const signedIn = useSession((s) => s.status === 'signedIn');
  const checkout = useCheckoutEnabled();
  const customProducts = useServerFlag('custom_products');
  const cart = useCart();
  const setItem = useSetCartItem();
  // The first option that can be bought, or the first one when none can.
  const [variantId, setVariantId] = useState(
    () =>
      (product.variants.find((v) => product.madeToOrder || v.stock > 0) ?? product.variants[0])!.id,
  );
  const [qty, setQty] = useState(1);
  const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0]!;
  const open = checkout && product.maker.acceptingOrders;
  const soldOut = !product.madeToOrder && variant.stock <= 0;
  const maxQty = product.madeToOrder ? 10 : Math.max(1, Math.min(10, variant.stock));
  const inBag = cart.data?.lines.find((l) => l.variantId === variant.id)?.quantity ?? 0;

  /** `signIn` opens sign-in for someone who is signed out (a sheet closes itself first). */
  const add = (added: () => void, signIn: () => void = signInToBuy, replaceCart = false) => {
    if (setItem.isPending) return;
    if (!signedIn) {
      signIn();
      return;
    }
    const quantity = Math.min(qty, maxQty);
    setItem.mutate(
      {
        variantId: variant.id,
        quantity: Math.min((replaceCart ? 0 : inBag) + quantity, 99),
        replaceCart,
      },
      {
        onSuccess: () => {
          track('cart_item_added', { product_id: product.id, quantity });
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
            () => undefined,
          );
          added();
        },
        onError: (err) => {
          const other = otherSellerOf(err);
          if (!other) {
            Alert.alert(t('bag.addFailed'), errorMessage(err, t));
            return;
          }
          Alert.alert(
            t('bag.otherMakerTitle'),
            t('bag.otherMakerBody', { name: other.businessName }),
            [
              { text: t('bag.keepBag'), style: 'cancel' },
              {
                text: t('bag.startNew'),
                style: 'destructive',
                onPress: () => add(added, signIn, true),
              },
            ],
          );
        },
      },
    );
  };

  return {
    variant,
    choose: (id: string) => {
      setVariantId(id);
      setQty(1);
    },
    optionLabel: (v: PublicProduct['variants'][number]) =>
      (language === 'ta' ? v.labelTa || v.label : v.label || v.labelTa) ?? '',
    qty: Math.min(qty, maxQty),
    setQty,
    maxQty,
    inBag,
    soldOut,
    /** False until ordering opens for everyone: say that, not "unavailable". */
    ordering: checkout,
    canBuy: open && !soldOut,
    // Made after asking, so it works even when the ready pieces are sold out.
    canCustomise: open && customProducts && !!product.customise,
    availability:
      product.madeToOrder && product.leadTimeDays
        ? t('catalog.madeToOrderDays', { count: product.leadTimeDays })
        : variant.stock > 0
          ? t('catalog.inStock', { count: variant.stock })
          : t('catalog.soldOut'),
    add,
    adding: setItem.isPending,
  };
}
export type Buy = ReturnType<typeof useBuy>;
