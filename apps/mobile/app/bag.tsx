import { type Cart, type CartLine, formatPaise, MAX_LINE_QUANTITY } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../src/components/BottomBar';
import { MakerAvatar } from '../src/components/MakerAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import { Block, BrandHeader, Divider, SectionTitle, Skeleton } from '../src/components/varor';
import { XImage } from '../src/components/XImage';
import { useCart, useCheckoutEnabled, useSetCartItem } from '../src/features/orders/api';
import { Bill } from '../src/features/orders/Bill';
import { QuantityStepper } from '../src/features/orders/parts';
import { useIsSaved, useSocialEnabled, useToggleSave } from '../src/features/social/api';
import { errorMessage } from '../src/lib/errors';
import { useSession } from '../src/store/session';

/** The bag: one maker, server prices, problems shown per line, then checkout. */
export default function BagScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const enabled = useCheckoutEnabled();
  const cart = useCart();
  const data = cart.data;
  const count = data?.lines.reduce((n, l) => n + l.quantity, 0) ?? 0;
  const blocked = data?.lines.some((l) => l.problem !== null) ?? false;
  const hasLines = !!data && data.lines.length > 0;
  const cheapest = data?.options.reduce(
    (a, b) => (a.totalPaise <= b.totalPaise ? a : b),
    data.options[0]!,
  );

  return (
    <SafeAreaView
      edges={hasLines ? ['top'] : ['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={count > 0 ? t('v.bag.titleCount', { count }) : t('bag.title')} />
      </View>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, gap: theme.space[2], paddingBottom: theme.space[6] }}
      >
        <OfflineBanner />
        {enabled && cart.isPending ? (
          <Block>
            <Skeleton height={48} />
            <Skeleton height={96} />
            <Skeleton height={96} />
          </Block>
        ) : enabled && cart.isError ? (
          <ErrorState message={errorMessage(cart.error, t)} onRetry={() => void cart.refetch()} />
        ) : !enabled || !hasLines ? (
          <EmptyState
            art="bag"
            title={t('bag.empty')}
            body={t('bag.emptyBody')}
            action={<Button label={t('social.browse')} onPress={() => router.navigate('/home')} />}
          />
        ) : (
          <>
            <Block style={{ paddingVertical: theme.space[2] }}>
              {data.seller ? <Maker seller={data.seller} /> : null}
              {data.lines.map((line) => (
                <View key={line.variantId}>
                  <Divider />
                  <BagLine line={line} />
                </View>
              ))}
            </Block>
            {data.seller && !data.seller.acceptingOrders ? (
              <Block tone="rosy">
                <Text>{t('catalog.page.notAccepting')}</Text>
              </Block>
            ) : null}
            <Block>
              <SectionTitle title={t('v.summary.title')} />
              <Bill
                rows={[
                  {
                    label: t('v.summary.items', { count }),
                    value: formatPaise(data.subtotalPaise),
                  },
                  ...data.options.map((o) => ({
                    label: t(`checkout.modes.${o.mode}`),
                    value:
                      o.deliveryFeePaise > 0 ? formatPaise(o.deliveryFeePaise) : t('checkout.free'),
                  })),
                ]}
                note={t('bag.inclGst')}
              />
            </Block>
            <Text
              variant="caption"
              color="inkMuted"
              style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[2] }}
            >
              {t('v.bag.oneMaker')}
            </Text>
          </>
        )}
      </ScrollView>
      {hasLines ? (
        <BottomBar>
          {blocked ? (
            <Text variant="label" color="critical" accessibilityLiveRegion="polite">
              {t('bag.fixProblems')}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[4] }}>
            <View accessible>
              <Text variant="caption" color="inkMuted">
                {data.options.some((o) => o.totalPaise !== cheapest?.totalPaise)
                  ? t('v.summary.from')
                  : t('v.summary.total')}
              </Text>
              <Text variant="title" maxFontSizeMultiplier={1.4}>
                {formatPaise(cheapest?.totalPaise ?? data.subtotalPaise)}
              </Text>
            </View>
            <Button
              style={{ flex: 1 }}
              label={t('bag.checkout')}
              disabled={blocked || data.options.length === 0 || !data.seller?.acceptingOrders}
              onPress={() => router.push('/checkout')}
            />
          </View>
        </BottomBar>
      ) : null}
    </SafeAreaView>
  );
}

function Maker({ seller }: { seller: NonNullable<Cart['seller']> }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('catalog.page.maker', { name: seller.businessName })}
      onPress={() => router.push(`/s/${seller.handle}`)}
      style={{
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
      }}
    >
      <MakerAvatar name={seller.businessName} size={40} />
      <View style={{ flex: 1 }}>
        <Text variant="heading" numberOfLines={1}>
          {seller.businessName}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {seller.areaName ?? seller.city}
        </Text>
      </View>
      <ChevronRight size={20} color={theme.colors.inkMuted} />
    </Pressable>
  );
}

function BagLine({ line }: { line: CartLine }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const reduced = useReducedMotion();
  const language = useSession((s) => s.language);
  const setItem = useSetCartItem();
  const canSave = useSocialEnabled();
  const saved = useIsSaved(line.productId);
  const save = useToggleSave(line.productId);
  const title =
    (language === 'ta' ? line.titleTa || line.title : line.title) || t('bag.unavailableItem');
  const label = language === 'ta' ? line.variantLabelTa || line.variantLabel : line.variantLabel;
  const failed = (err: unknown) => Alert.alert(t('bag.updateFailed'), errorMessage(err, t));
  const change = (quantity: number) =>
    setItem.mutate({ variantId: line.variantId, quantity }, { onError: failed });
  // Leaves the bag only once it is safely in the wishlist.
  const moveToWishlist = () =>
    saved ? change(0) : save.mutate({ on: true }, { onSuccess: () => change(0), onError: failed });
  const max = Math.min(MAX_LINE_QUANTITY, Math.max(line.available ?? 0, line.quantity));
  const busy = setItem.isPending || save.isPending;

  return (
    <Animated.View
      layout={reduced ? undefined : LinearTransition}
      exiting={reduced ? undefined : FadeOut}
      style={{ paddingTop: theme.space[4], paddingBottom: theme.space[1] }}
    >
      <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={[title, label, formatPaise(line.unitPricePaise)]
            .filter(Boolean)
            .join(', ')}
          onPress={() => router.push(`/p/${line.productId}`)}
          style={{ width: 96, opacity: line.problem === 'unavailable' ? 0.5 : 1 }}
        >
          <XImage image={line.photo} aspectRatio={1} accessibilityLabel={title} />
        </Pressable>
        <View style={{ flex: 1, gap: theme.space[1] }}>
          <Text variant="label" numberOfLines={2}>
            {title}
          </Text>
          {label ? (
            <Text variant="caption" color="inkMuted">
              {label}
            </Text>
          ) : null}
          {line.problem ? (
            <Text variant="caption" weight={600} color="critical">
              {line.problem === 'unavailable'
                ? t('bag.problemUnavailable')
                : t('bag.problemStock', { count: line.available ?? 0 })}
            </Text>
          ) : null}
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: theme.space[2],
              marginTop: 'auto',
            }}
          >
            <Text variant="price">{formatPaise(line.unitPricePaise * line.quantity)}</Text>
            {line.problem === 'unavailable' ? null : (
              <QuantityStepper
                value={line.quantity}
                min={1}
                max={max}
                label={title}
                busy={busy}
                onChange={change}
              />
            )}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space[5] }}>
        <LineAction
          label={t('bag.removeShort')}
          a11y={t('bag.remove', { title })}
          disabled={busy}
          onPress={() => change(0)}
        />
        {canSave && line.problem !== 'unavailable' ? (
          <LineAction
            label={t('v.bag.moveToWishlist')}
            a11y={t('v.bag.moveToWishlistLabel', { title })}
            disabled={busy}
            onPress={moveToWishlist}
          />
        ) : null}
      </View>
    </Animated.View>
  );
}

function LineAction({
  label,
  a11y,
  disabled,
  onPress,
}: {
  label: string;
  a11y: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 48, justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}
    >
      <Text variant="label" color="brand">
        {label}
      </Text>
    </Pressable>
  );
}
