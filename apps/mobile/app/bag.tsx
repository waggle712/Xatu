import { type Cart, type CartLine, formatPaise, MAX_LINE_QUANTITY } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { ArrowRight, Bike, Info, Minus, Plus, Store, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { HexAvatar } from '../src/components/HexAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import {
  BrandHeader,
  Card,
  Divider,
  IconButton,
  PageTitle,
  Rise,
  Skeleton,
  Skyline,
  Tag,
} from '../src/components/varor';
import { XImage } from '../src/components/XImage';
import { makerExtras } from '../src/demo/extras';
import { demoImage } from '../src/demo/fixtures';
import { distanceText } from '../src/features/discovery/FeedParts';
import { useCart, useCheckoutEnabled, useSetCartItem } from '../src/features/orders/api';
import { errorMessage } from '../src/lib/errors';
import { useSession } from '../src/store/session';

/** The bag: one maker, server prices, problems shown per line, then checkout. */
export default function BagScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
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
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader />
      </View>
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: 120 + insets.bottom,
          gap: theme.space[4],
        }}
      >
        <PageTitle
          title={count > 0 ? t('v.bag.titleCount', { count }) : t('bag.title')}
          subtitle={t('v.bag.subtitle')}
        />
        <OfflineBanner />
        {!enabled ? (
          <EmptyState title={t('bag.empty')} body={t('bag.emptyBody')} />
        ) : cart.isPending ? (
          <View style={{ gap: theme.space[3] }}>
            <Skeleton height={72} radius={20} />
            <Skeleton height={110} radius={20} />
            <Skeleton height={110} radius={20} />
          </View>
        ) : cart.isError ? (
          <ErrorState message={errorMessage(cart.error, t)} onRetry={() => void cart.refetch()} />
        ) : !hasLines ? (
          <View style={{ gap: theme.space[4] }}>
            <EmptyState
              title={t('bag.empty')}
              body={t('bag.emptyBody')}
              action={
                <Button label={t('social.browse')} onPress={() => router.navigate('/home')} />
              }
            />
            <Skyline height={80} variant="line" />
          </View>
        ) : (
          <>
            <Rise>
              <Card style={{ gap: 0, padding: 0, overflow: 'hidden' }}>
                {data.seller ? (
                  <MakerHeader
                    seller={data.seller}
                    delivers={data.options.some((o) => o.mode === 'local_delivery')}
                  />
                ) : null}
                <Divider />
                {data.lines.map((line, i) => (
                  <View key={line.variantId}>
                    {i > 0 ? <Divider /> : null}
                    <BagLine line={line} />
                  </View>
                ))}
              </Card>
            </Rise>
            <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'flex-start' }}>
              <Info size={16} color={theme.colors.inkMuted} style={{ marginTop: 3 }} />
              <Text variant="caption" color="inkMuted" style={{ flex: 1 }}>
                {t('v.bag.oneMaker')}
              </Text>
            </View>
            {data.seller && !data.seller.acceptingOrders ? (
              <Card tone="coral">
                <Text>{t('catalog.page.notAccepting')}</Text>
              </Card>
            ) : null}
            <Card style={{ gap: theme.space[2] }}>
              <Text variant="title">{t('v.summary.title')}</Text>
              <Row
                label={t('v.summary.items', { count })}
                value={formatPaise(data.subtotalPaise)}
              />
              {data.options.map((o) => (
                <Row
                  key={o.mode}
                  label={t(`checkout.modes.${o.mode}`)}
                  value={
                    o.deliveryFeePaise > 0 ? formatPaise(o.deliveryFeePaise) : t('checkout.free')
                  }
                  muted
                />
              ))}
              <Divider />
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                }}
              >
                <Text variant="heading">{t('v.summary.from')}</Text>
                <Text variant="title">
                  {formatPaise(cheapest?.totalPaise ?? data.subtotalPaise)}
                </Text>
              </View>
              <Text variant="caption" color="inkMuted">
                {t('bag.inclGst')}
              </Text>
            </Card>
            {blocked ? (
              <Text color="critical" accessibilityLiveRegion="polite">
                {t('bag.fixProblems')}
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
      {hasLines ? (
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
          }}
        >
          <Button
            label={t('v.bag.proceed')}
            trailingIcon={<ArrowRight size={22} color={theme.colors.onMarigold} />}
            disabled={blocked || data.options.length === 0 || !data.seller?.acceptingOrders}
            onPress={() => router.push('/checkout')}
          />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
      <Text color={muted ? 'inkMuted' : 'ink'} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Text color={muted ? 'inkMuted' : 'ink'}>{value}</Text>
    </View>
  );
}

function MakerHeader({
  seller,
  delivers,
}: {
  seller: NonNullable<Cart['seller']>;
  /** From the cart's real delivery options, not demo data. */
  delivers: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const x = makerExtras(seller.handle);
  const logo = x?.logo ? demoImage(x.logo) : x?.portrait ? demoImage(x.portrait) : null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('catalog.page.maker', { name: seller.businessName })}
      onPress={() => router.push(`/s/${seller.handle}`)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[4],
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          overflow: 'hidden',
          backgroundColor: theme.colors.surfaceWarm,
        }}
      >
        {logo ? (
          <XImage image={logo} aspectRatio={1} accessibilityLabel="" />
        ) : (
          <HexAvatar name={seller.businessName} size={52} />
        )}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>
            {seller.businessName}
          </Text>
          {x?.verified ? <VerifiedIcon size={16} color={theme.colors.sage} /> : null}
        </View>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {[seller.areaName ?? seller.city, x ? distanceText(x.distanceKm, t) : null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Tag
        label={delivers ? t('v.bag.delivers') : t('v.bag.pickupOnly')}
        icon={
          delivers ? (
            <Bike size={12} color={theme.colors.brand} />
          ) : (
            <Store size={12} color={theme.colors.brand} />
          )
        }
      />
    </Pressable>
  );
}

function BagLine({ line }: { line: CartLine }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const reduced = useReducedMotion();
  const language = useSession((s) => s.language);
  const setItem = useSetCartItem();
  const title =
    (language === 'ta' ? line.titleTa || line.title : line.title) || t('bag.unavailableItem');
  const label = language === 'ta' ? line.variantLabelTa || line.variantLabel : line.variantLabel;
  const change = (quantity: number) =>
    setItem.mutate(
      { variantId: line.variantId, quantity },
      { onError: (err) => Alert.alert(t('bag.updateFailed'), errorMessage(err, t)) },
    );
  const max = Math.min(MAX_LINE_QUANTITY, Math.max(line.available ?? 0, line.quantity));

  return (
    <Animated.View
      layout={reduced ? undefined : LinearTransition}
      exiting={reduced ? undefined : FadeOut}
      style={{
        flexDirection: 'row',
        gap: theme.space[3],
        padding: theme.space[3],
        paddingRight: theme.space[2],
      }}
    >
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={[title, label, formatPaise(line.unitPricePaise)]
          .filter(Boolean)
          .join(', ')}
        onPress={() => router.push(`/p/${line.productId}`)}
        style={{ width: 92 }}
      >
        <XImage
          image={line.photo}
          aspectRatio={1}
          borderRadius={theme.radius.md}
          accessibilityLabel={title}
        />
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Text variant="label" numberOfLines={2} style={{ flex: 1, paddingTop: 4 }}>
            {title}
          </Text>
          <IconButton
            label={t('bag.remove', { title })}
            icon={<X size={18} color={theme.colors.inkMuted} />}
            onPress={() => change(0)}
          />
        </View>
        {label ? (
          <Text variant="caption" color="inkMuted" style={{ marginTop: -12 }}>
            {label}
          </Text>
        ) : null}
        {line.problem ? (
          <Text variant="caption" color="critical">
            {line.problem === 'unavailable'
              ? t('bag.problemUnavailable')
              : t('bag.problemStock', { count: line.available ?? 0 })}
          </Text>
        ) : null}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: 'auto',
          }}
        >
          <Text variant="price">{formatPaise(line.unitPricePaise * line.quantity)}</Text>
          {line.problem === 'unavailable' ? null : (
            <View
              accessibilityLabel={t('bag.quantityOf', { title, count: line.quantity })}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                borderRadius: 999,
                borderWidth: 1,
                borderColor: theme.colors.line,
              }}
            >
              <IconButton
                label={line.quantity <= 1 ? t('bag.remove', { title }) : t('bag.less')}
                icon={<Minus size={16} color={theme.colors.ink} />}
                onPress={() => change(line.quantity - 1)}
              />
              <Text variant="label" style={{ minWidth: 18, textAlign: 'center' }}>
                {String(line.quantity)}
              </Text>
              <IconButton
                label={t('bag.more')}
                icon={
                  <Plus
                    size={16}
                    color={line.quantity >= max ? theme.colors.taupe : theme.colors.ink}
                  />
                }
                onPress={() => (line.quantity < max ? change(line.quantity + 1) : undefined)}
              />
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );
}
