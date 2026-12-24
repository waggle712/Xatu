import { APP_NAME } from '@xatu/config/brand';
import { type PublicShop, WEEKDAYS } from '@xatu/shared';
import { Button, Chip, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowUpDown,
  Bike,
  CalendarDays,
  Clock,
  Leaf,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChoiceSheet } from '../../src/components/ChoiceSheet';
import { HexAvatar } from '../../src/components/HexAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { BrandHeader, Card, Rise, Skeleton, Tag } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { makerExtras } from '../../src/demo/extras';
import { demoImage } from '../../src/demo/fixtures';
import { useShopProducts } from '../../src/features/catalog/api';
import { distanceText } from '../../src/features/discovery/FeedParts';
import { TileGrid } from '../../src/features/discovery/ProductTile';
import { useBagCount, useCheckoutEnabled } from '../../src/features/orders/api';
import { useMyShop, usePublicShop } from '../../src/features/shop/api';
import { AskSellerButton } from '../../src/features/shopchat/AskSellerButton';
import { FollowButton, ReportLink, ShareButton } from '../../src/features/social/SocialButtons';
import { track, useFeatureFlag } from '../../src/lib/analytics';
import { errorMessage } from '../../src/lib/errors';
import { consumeLink } from '../../src/lib/pendingLink';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';
import { useActiveGroup } from '../../src/features/groups/api';
import { useServerFlag } from '../../src/features/flags/api';
import { useShopReviews } from '../../src/features/trust/api';
import { ReviewList } from '../../src/features/trust/parts';

type Tab = 'products' | 'reviews' | 'about';

export default function PublicShopScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const query = usePublicShop(handle);
  const pull = useRefreshByUser(query.refetch);
  const bag = useBagCount();
  const checkout = useCheckoutEnabled();
  useEffect(() => {
    const link = consumeLink(`/s/${handle}`);
    if (link) track('share_link_opened', { target_type: 'shop', signed_in: !link.afterSignIn });
  }, [handle]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader
          right={
            query.data ? (
              <ShareButton
                subject={{
                  type: 'shop',
                  handle: query.data.handle,
                  businessName: query.data.businessName,
                }}
              />
            ) : null
          }
        />
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 + insets.bottom, gap: theme.space[4] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <OfflineBanner />
        </View>
        {query.isPending ? (
          <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
            <Skeleton height={170} radius={24} />
            <Skeleton height={26} width="60%" />
            <Skeleton height={80} radius={20} />
          </View>
        ) : query.isError ? (
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <ErrorState
              message={errorMessage(query.error, t)}
              onRetry={() => void query.refetch()}
            />
          </View>
        ) : (
          <ShopProfile shop={query.data} />
        )}
      </ScrollView>
      {query.data ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            flexDirection: 'row',
            gap: theme.space[3],
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[3],
            paddingBottom: insets.bottom + theme.space[3],
            backgroundColor: theme.colors.surfaceRaised,
            borderTopWidth: 1,
            borderTopColor: theme.colors.line,
          }}
        >
          <View style={{ flex: 1 }}>
            <FollowButton handle={query.data.handle} businessName={query.data.businessName} />
          </View>
          <AskSellerButton shopHandle={query.data.handle} />
          {checkout ? (
            <Button
              style={{ flex: 1.3 }}
              label={bag > 0 ? t('v.store.viewBag', { count: bag }) : t('v.store.emptyBag')}
              icon={<ShoppingBag size={20} color={theme.colors.onMarigold} />}
              disabled={bag === 0}
              onPress={() => router.push('/bag')}
            />
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function ShopProfile({ shop }: { shop: PublicShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 600) - theme.space[4] * 2;
  const language = useSession((s) => s.language);
  const catalog = useFeatureFlag('catalog');
  const [tab, setTab] = useState<Tab>('products');
  const [sort, setSort] = useState<'popular' | 'priceLow' | 'priceHigh'>('popular');
  const [sorting, setSorting] = useState(false);
  const x = makerExtras(shop.handle);
  const rating = useShopReviews(shop.handle).data?.summary;
  const products = useShopProducts(shop.handle, catalog);
  const story =
    (language === 'ta' ? (shop.storyTa ?? shop.storyEn) : (shop.storyEn ?? shop.storyTa)) ?? '';
  const items = useMemo(() => {
    const list = (products.data?.pages.flatMap((p) => p.items) ?? []).map((p) => ({
      ...p,
      maker: { handle: shop.handle, businessName: shop.businessName, verified: shop.verified },
    }));
    if (sort === 'priceLow') list.sort((a, b) => a.fromPricePaise - b.fromPricePaise);
    if (sort === 'priceHigh') list.sort((a, b) => b.fromPricePaise - a.fromPricePaise);
    return list;
  }, [products.data, shop, sort]);
  const logo = x?.logo ? demoImage(x.logo) : null;

  const stats = [
    ...(rating && rating.average !== null
      ? [
          {
            icon: Star,
            value: rating.average.toFixed(1),
            label: t('v.store.reviews', { count: rating.count }),
          },
        ]
      : []),
    {
      icon: Package,
      value: shop.completedOrderCount.toLocaleString('en-IN'),
      label: t('shop.public.completed'),
    },
    ...(x
      ? [{ icon: MapPin, value: distanceText(x.distanceKm, t), label: t('v.store.away') }]
      : []),
    ...(x
      ? [
          {
            icon: CalendarDays,
            value: t('v.store.years', { count: x.yearsOnVaror }),
            label: t('v.store.onApp', { app: APP_NAME }),
          },
        ]
      : [{ icon: Sparkles, value: String(shop.followerCount), label: t('social.followers') }]),
  ];

  return (
    <View style={{ gap: theme.space[4] }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <View
          style={{
            borderRadius: theme.radius.lg,
            overflow: 'hidden',
            backgroundColor: theme.colors.sageSoft,
          }}
        >
          {shop.cover ? (
            <XImage
              image={shop.cover}
              aspectRatio={2.4}
              borderRadius={0}
              accessibilityLabel={shop.businessName}
            />
          ) : (
            <View style={{ aspectRatio: 2.4 }} />
          )}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: theme.space[3],
            marginTop: -40,
            paddingHorizontal: theme.space[2],
          }}
        >
          <View
            style={{
              width: 88,
              height: 88,
              borderRadius: 44,
              overflow: 'hidden',
              borderWidth: 4,
              borderColor: theme.colors.surface,
              backgroundColor: theme.colors.surfaceRaised,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {logo ? (
              <XImage image={logo} aspectRatio={1} accessibilityLabel="" />
            ) : (
              <HexAvatar name={shop.businessName} size={72} />
            )}
          </View>
          <View style={{ flex: 1, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text
                variant="title"
                accessibilityRole="header"
                numberOfLines={2}
                style={{ flexShrink: 1 }}
              >
                {shop.businessName}
              </Text>
              {shop.verified ? <VerifiedIcon size={20} color={theme.colors.sage} /> : null}
            </View>
            <Text variant="caption" color="inkMuted">
              {[
                shop.category
                  ? language === 'ta'
                    ? shop.category.nameTa
                    : shop.category.nameEn
                  : null,
                shop.city,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
        </View>
      </View>

      <Rise style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
        <View
          style={{
            flexDirection: 'row',
            borderRadius: theme.radius.lg,
            borderWidth: 1,
            borderColor: theme.colors.line,
            backgroundColor: theme.colors.surfaceRaised,
          }}
        >
          {stats.map((s, i) => (
            <View
              key={s.label}
              accessible
              accessibilityLabel={`${s.value} ${s.label}`}
              style={{
                flex: 1,
                alignItems: 'center',
                paddingVertical: theme.space[3],
                paddingHorizontal: 2,
                borderLeftWidth: i ? 1 : 0,
                borderLeftColor: theme.colors.line,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <s.icon
                  size={15}
                  color={theme.colors.brand}
                  fill={s.icon === Star ? theme.colors.brand : 'transparent'}
                />
                <Text variant="label" numberOfLines={1}>
                  {s.value}
                </Text>
              </View>
              <Text
                variant="caption"
                color="inkMuted"
                numberOfLines={2}
                maxFontSizeMultiplier={1.4}
                style={{ textAlign: 'center', lineHeight: 15 }}
              >
                {s.label}
              </Text>
            </View>
          ))}
        </View>
        {story ? <Text>{story}</Text> : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          <Tag label={t('v.store.homemade')} icon={<Leaf size={12} color={theme.colors.brand} />} />
          {shop.verified ? (
            <Tag
              label={t('v.store.checked')}
              icon={<ShieldCheck size={12} color={theme.colors.brand} />}
            />
          ) : null}
          {shop.pickupAvailable ? (
            <Tag
              label={t('shop.public.pickup')}
              icon={<ShoppingBag size={12} color={theme.colors.brand} />}
            />
          ) : null}
          {shop.localDelivery ? (
            <Tag
              label={t('shop.public.localDelivery')}
              icon={<Bike size={12} color={theme.colors.brand} />}
            />
          ) : null}
        </View>
        {shop.status === 'paused' ? (
          <Card tone="coral">
            <Text>{t('shop.public.paused')}</Text>
          </Card>
        ) : null}
      </Rise>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
      >
        {(['products', 'reviews', 'about'] as Tab[]).map((k) => (
          <Chip
            key={k}
            accessibilityRole="tab"
            label={
              k === 'reviews' && x
                ? t('v.store.tabReviewsCount', { count: x.reviews })
                : t(`v.store.tab.${k}`)
            }
            selected={tab === k}
            onPress={() => setTab(k)}
          />
        ))}
      </ScrollView>

      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
        {tab === 'products' ? (
          !catalog ? (
            <EmptyState
              title={t('shop.public.noProducts')}
              body={t('shop.public.noProductsBody')}
            />
          ) : products.isPending ? (
            <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
              <Skeleton height={240} width="48%" radius={24} />
              <Skeleton height={240} width="48%" radius={24} />
            </View>
          ) : products.isError ? (
            <ErrorState
              message={errorMessage(products.error, t)}
              onRetry={() => void products.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title={t('shop.public.noProducts')}
              body={t('shop.public.noProductsBody')}
            />
          ) : (
            <>
              <View
                style={{
                  flexDirection: 'row',
                  // Tamil labels are long: the sort button drops to its own line, not off the edge.
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space[2],
                }}
              >
                <Text variant="heading">{t('v.store.allProducts', { count: items.length })}</Text>
                <Chip
                  label={t(`v.sort.${sort}`)}
                  icon={(c) => <ArrowUpDown size={14} color={c} />}
                  onPress={() => setSorting(true)}
                />
              </View>
              <TileGrid items={items} width={contentWidth} source="feed" />
              {sorting ? (
                <ChoiceSheet
                  title={t('v.sort.title')}
                  choices={(['popular', 'priceLow', 'priceHigh'] as const).map((s) => ({
                    label: t(`v.sort.${s}`),
                    selected: s === sort,
                    onPress: () => setSort(s),
                  }))}
                  closeLabel={t('v.cancel')}
                  onClose={() => setSorting(false)}
                />
              ) : null}
            </>
          )
        ) : tab === 'reviews' ? (
          <ShopReviews handle={shop.handle} />
        ) : (
          <About shop={shop} />
        )}
        <GroupEntry shop={shop} />
        <ReportLink target={{ type: 'shop', handle: shop.handle }} />
      </View>
    </View>
  );
}

/** Real reviews (prompt 19). The shop's own maker can reply to each one once. */
function ShopReviews({ handle }: { handle: string }) {
  const reviews = useShopReviews(handle);
  const mine = useMyShop();
  return <ReviewList page={reviews.data} canReply={mine.data?.handle === handle} />;
}

function About({ shop }: { shop: PublicShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[3] }}>
      <Card style={{ gap: theme.space[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <MapPin size={18} color={theme.colors.brand} />
          <Text variant="heading">{t('v.store.where')}</Text>
        </View>
        <Text color="inkMuted">
          {[shop.areaName, shop.city].filter(Boolean).join(', ')} ({t('shop.public.approx')})
        </Text>
      </Card>
      <Card style={{ gap: theme.space[1] }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[2],
            marginBottom: theme.space[1],
          }}
        >
          <Clock size={18} color={theme.colors.brand} />
          <Text variant="heading">{t('shop.public.hours')}</Text>
        </View>
        {WEEKDAYS.map((d) => (
          <View
            key={d}
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              gap: theme.space[2],
              minHeight: 28,
            }}
          >
            <Text variant="label">{t(`shop.hours.days.${d}`)}</Text>
            <Text variant="label" color="inkMuted">
              {(shop.openingHours[d] ?? []).map((r) => `${r.open}–${r.close}`).join(', ') ||
                t('shop.hours.closed')}
            </Text>
          </View>
        ))}
      </Card>
      <Card tone="warm" style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.store.policies')}</Text>
        <Text color="inkMuted">{t('v.store.policiesBody')}</Text>
      </Card>
    </View>
  );
}

/**
 * Order Together (prompt 29): start a group here, or (while shopping for one) a reminder that
 * this bag goes into the group.
 */
function GroupEntry({ shop }: { shop: PublicShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('group_orders');
  const checkout = useCheckoutEnabled();
  const active = useActiveGroup((s) => s.group);
  const mine = useMyShop();
  if (!on || !checkout || !shop.pickupAvailable || shop.status !== 'active') return null;
  if (mine.data?.handle === shop.handle) return null;
  if (active?.shopHandle === shop.handle) {
    return (
      <Card tone="sage" style={{ gap: theme.space[1] }}>
        <Text variant="heading">
          {t('group.shoppingFor', { name: active.title ?? t('group.title') })}
        </Text>
        <Text color="inkMuted">{t('group.shoppingBody')}</Text>
      </Card>
    );
  }
  return (
    <Card tone="warm" style={{ gap: theme.space[2] }}>
      <Text variant="heading">{t('group.promoTitle')}</Text>
      <Text color="inkMuted">{t('group.promoBody')}</Text>
      <Button
        variant="secondary"
        label={t('group.startTitle')}
        onPress={() =>
          router.push({
            pathname: '/together/new',
            params: { handle: shop.handle, name: shop.businessName },
          } as never)
        }
      />
    </Card>
  );
}
