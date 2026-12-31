import type { ProductCard, PublicShop } from '@xatu/shared';
import { WEEKDAYS } from '@xatu/shared';
import { Button, Chip, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowUpDown } from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../../src/components/BottomBar';
import { ChoiceSheet } from '../../src/components/ChoiceSheet';
import { initials, makerColours } from '../../src/components/MakerAvatar';
import { PhotoPage } from '../../src/components/PhotoPage';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { SwingTag } from '../../src/components/SwingTag';
import { Tabs } from '../../src/components/Tabs';
import { BackIcon, Card, Skeleton } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { useShopProducts } from '../../src/features/catalog/api';
import { useCollections } from '../../src/features/collections/api';
import { CollectionShelf } from '../../src/features/collections/CollectionShelf';
import { useReelsOf } from '../../src/features/reels/api';
import { ReelRail } from '../../src/features/reels/ReelRail';
import { FIRST_PRODUCTS, TileGrid, TileSkeletons } from '../../src/features/discovery/ProductTile';
import { useBagCount, useCheckoutEnabled } from '../../src/features/orders/api';
import { useMyShop, usePublicShop } from '../../src/features/shop/api';
import { clockLabel, closedText, istNow, openState } from '../../src/features/shop/openNow';
import { AskSellerButton, useCanAsk } from '../../src/features/shopchat/AskSellerButton';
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
type Sort = 'newest' | 'price_low' | 'price_high';
const SORTS: Sort[] = ['newest', 'price_low', 'price_high'];

/** Low enough that the first products stand on the same screen. */
const coverHeightFor = (width: number) => Math.min(Math.round(width * 0.4), 260);

/** A maker's shop: their cover, their name on the tag, then what they make. Their story is in About. */
export default function PublicShopScreen() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const query = usePublicShop(handle);
  const pull = useRefreshByUser(query.refetch);
  useEffect(() => {
    const link = consumeLink(`/s/${handle}`);
    if (link) track('share_link_opened', { target_type: 'shop', signed_in: !link.afterSignIn });
  }, [handle]);

  if (query.isSuccess) return <ShopProfile key={handle} shop={query.data} pull={pull} />;
  if (query.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <Skeleton height={coverHeightFor(width)} radius={0} />
        <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
          <Skeleton height={28} width="60%" />
          <Skeleton height={54} />
          <TileSkeletons width={width - theme.space[4] * 2} count={2} />
        </View>
        <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 4, left: 8 }}>
          <BackIcon overlay />
        </SafeAreaView>
      </View>
    );
  }
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[2] }}>
        <BackIcon />
      </View>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <OfflineBanner />
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
      </View>
    </SafeAreaView>
  );
}

function ShopProfile({
  shop,
  pull,
}: {
  shop: PublicShop;
  pull: ReturnType<typeof useRefreshByUser>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const language = useSession((s) => s.language);
  const checkout = useCheckoutEnabled();
  const canAsk = useCanAsk(shop.handle);
  const bag = useBagCount();
  const [tab, setTab] = useState<Tab>('products');
  const reels = useReelsOf({ shop: shop.handle });
  const collections = useCollections({ shop: shop.handle });
  const reviews = useShopReviews(shop.handle);
  const rating = reviews.data?.summary;
  const story =
    (language === 'ta' ? (shop.storyTa ?? shop.storyEn) : (shop.storyEn ?? shop.storyTa)) ?? '';
  const height = coverHeightFor(width);
  const [bg, fg] = makerColours(shop.businessName);
  const open = shop.status === 'active' ? openState(shop.openingHours) : null;
  const numbers = [
    rating && rating.average !== null
      ? { value: rating.average.toFixed(1), label: t('v.store.reviews', { count: rating.count }) }
      : null,
    shop.completedOrderCount > 0
      ? {
          value: shop.completedOrderCount.toLocaleString('en-IN'),
          label: t('shop.public.completed'),
        }
      : null,
    shop.followerCount > 0
      ? {
          value: shop.followerCount.toLocaleString('en-IN'),
          label: t('social.followers', { count: shop.followerCount }),
        }
      : null,
  ].filter((n) => n !== null);

  return (
    <PhotoPage
      title={shop.businessName}
      pull={pull}
      photoHeight={height}
      photo={
        shop.cover ? (
          <XImage
            image={shop.cover}
            aspectRatio={width / height}
            borderRadius={0}
            accessibilityLabel={shop.businessName}
          />
        ) : (
          <View
            style={{
              height,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.colors[bg],
            }}
          >
            <Text
              color={fg}
              weight={700}
              maxFontSizeMultiplier={1}
              style={{ fontSize: 76, lineHeight: 90 }}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {initials(shop.businessName)}
            </Text>
          </View>
        )
      }
      actions={
        <ShareButton
          overlay
          subject={{ type: 'shop', handle: shop.handle, businessName: shop.businessName }}
        />
      }
      footer={
        checkout && bag > 0 ? (
          <BottomBar>
            <Button
              label={t('v.store.viewBag', { count: bag })}
              onPress={() => router.push('/bag')}
            />
          </BottomBar>
        ) : null
      }
    >
      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
        <SwingTag style={{ marginTop: -44, minHeight: 88 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text
                variant="title"
                accessibilityRole="header"
                numberOfLines={2}
                style={{ flexShrink: 1 }}
              >
                {shop.businessName}
              </Text>
              {shop.verified ? <VerifiedIcon size={20} color={theme.colors.midnight} /> : null}
            </View>
            <Text variant="label" weight={500} color="inkMuted">
              {[
                shop.category
                  ? language === 'ta'
                    ? shop.category.nameTa
                    : shop.category.nameEn
                  : null,
                shop.areaName ?? shop.city,
              ]
                .filter(Boolean)
                .join(', ')}
            </Text>
            {shop.verified ? (
              <Text variant="caption" weight={600} color="midnight">
                {t('shop.public.verified')}
              </Text>
            ) : null}
          </View>
        </SwingTag>
        <OfflineBanner />

        {numbers.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space[4] }}>
            {numbers.map((n) => (
              <Text key={n.label} variant="label" weight={400} color="inkMuted">
                <Text variant="label" weight={700}>
                  {n.value}
                </Text>{' '}
                {n.label}
              </Text>
            ))}
          </View>
        ) : null}
        {open ? (
          <Text variant="label" color={open.open ? 'sage' : 'inkMuted'}>
            {open.open
              ? t('v.store.openUntil', { time: clockLabel(open.until, language) })
              : t(closedText({ order: checkout, ask: canAsk }))}
          </Text>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
          <FollowButton size="small" handle={shop.handle} businessName={shop.businessName} />
          <AskSellerButton short size="small" shopHandle={shop.handle} />
        </View>
        {shop.status === 'paused' ? (
          <Card tone="coral">
            <Text>{t('shop.public.paused')}</Text>
          </Card>
        ) : null}
      </View>

      <View style={{ paddingTop: theme.space[3], paddingBottom: theme.space[3] }}>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'products', label: t('v.store.tab.products'), count: shop.liveProductCount },
            { key: 'reviews', label: t('v.store.tab.reviews'), count: rating?.count },
            { key: 'about', label: t('v.store.tab.about') },
          ]}
        />
      </View>

      {tab === 'products' ? (
        <Products shop={shop} width={Math.min(width, 720) - theme.space[4] * 2}>
          <ReelRail title={t('reels.shopRow')} reels={reels.data ?? []} />
          <CollectionShelf
            title={t('collections.shop')}
            collections={collections.data}
            width={Math.min(width, 720)}
          />
        </Products>
      ) : null}
      <View
        style={{
          paddingHorizontal: theme.space[4],
          paddingTop: tab === 'products' ? theme.space[5] : 0,
          gap: theme.space[5],
        }}
      >
        {tab === 'products' ? null : tab === 'reviews' ? (
          <ShopReviews handle={shop.handle} />
        ) : (
          <About shop={shop} story={story} />
        )}
        <GroupEntry shop={shop} />
        <ReportLink target={{ type: 'shop', handle: shop.handle }} />
      </View>
    </PhotoPage>
  );
}

function sorted(list: ProductCard[], sort: Sort): ProductCard[] {
  if (sort === 'newest') return list;
  const sign = sort === 'price_low' ? 1 : -1;
  return [...list].sort((a, b) => sign * (a.fromPricePaise - b.fromPricePaise));
}

/** What they make; `children` (reels, collections) comes after the first products. */
function Products({
  shop,
  width,
  children,
}: {
  shop: PublicShop;
  width: number;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const catalog = useFeatureFlag('catalog');
  const products = useShopProducts(shop.handle, catalog);
  const [sort, setSort] = useState<Sort>('newest');
  const [sorting, setSorting] = useState(false);
  const items = useMemo(
    () => sorted(products.data?.pages.flatMap((p) => p.items) ?? [], sort),
    [products.data, sort],
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = products;
  // The cheapest of the first page is not the cheapest of the shop: get everything before sorting.
  useEffect(() => {
    if (sort !== 'newest' && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [sort, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const side = { paddingHorizontal: theme.space[4], gap: theme.space[4] };
  if (catalog && products.isPending) {
    return (
      <View style={side}>
        <TileSkeletons width={width} />
      </View>
    );
  }
  if (products.isError && items.length === 0) {
    return (
      <View style={side}>
        <ErrorState
          message={errorMessage(products.error, t)}
          onRetry={() => void products.refetch()}
        />
      </View>
    );
  }
  if (items.length === 0) {
    return (
      <>
        <View style={side}>
          <EmptyState
            art="shop"
            title={t('shop.public.noProducts')}
            body={t('shop.public.noProductsBody')}
          />
        </View>
        {children}
      </>
    );
  }
  const rest = items.slice(FIRST_PRODUCTS);
  return (
    <View style={{ gap: theme.space[4] }}>
      <View style={side}>
        {items.length > 3 ? (
          <View style={{ flexDirection: 'row' }}>
            <Chip
              label={t(`v.sort.${sort}`)}
              accessibilityLabel={`${t('v.sort.title')}, ${t(`v.sort.${sort}`)}`}
              icon={(c) => <ArrowUpDown size={16} color={c} />}
              onPress={() => setSorting(true)}
            />
          </View>
        ) : null}
        <TileGrid items={items.slice(0, FIRST_PRODUCTS)} width={width} source="feed" />
      </View>
      <View>{children}</View>
      {rest.length > 0 || hasNextPage ? (
        <View style={side}>
          <TileGrid items={rest} width={width} source="feed" />
          {hasNextPage ? (
            <Button
              variant="secondary"
              label={t('catalog.page.loadMore')}
              loading={isFetchingNextPage}
              onPress={() => void fetchNextPage()}
            />
          ) : null}
        </View>
      ) : null}
      {sorting ? (
        <ChoiceSheet
          title={t('v.sort.title')}
          choices={SORTS.map((s) => ({
            label: t(`v.sort.${s}`),
            selected: s === sort,
            onPress: () => setSort(s),
          }))}
          closeLabel={t('v.cancel')}
          onClose={() => setSorting(false)}
        />
      ) : null}
    </View>
  );
}

/** The shop's own maker can reply to each review once. */
function ShopReviews({ handle }: { handle: string }) {
  const reviews = useShopReviews(handle);
  const mine = useMyShop();
  return <ReviewList page={reviews.data} canReply={mine.data?.handle === handle} />;
}

/** Where, when and how: the facts a buyer needs before ordering or going there. */
function About({ shop, story }: { shop: PublicShop; story: string }) {
  const { t } = useTranslation();
  const language = useSession((x) => x.language);
  const theme = useTheme();
  const today = istNow().day;
  const ways = [
    shop.pickupAvailable ? t('v.product.mode.pickup') : null,
    shop.localDelivery ? t('v.product.mode.local_delivery') : null,
  ].filter((x) => x !== null);
  return (
    <View style={{ gap: theme.space[5] }}>
      {story ? (
        <View style={{ gap: theme.space[1] }}>
          <Text variant="heading">{t('shop.public.story')}</Text>
          <Text>{story}</Text>
        </View>
      ) : null}
      <View style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.store.where')}</Text>
        <Text>
          {[shop.areaName, shop.city].filter(Boolean).join(', ')} ({t('shop.public.approx')})
        </Text>
      </View>
      {ways.length > 0 ? (
        <View style={{ gap: theme.space[1] }}>
          <Text variant="heading">{t('catalog.page.howToGet')}</Text>
          {ways.map((w) => (
            <Text key={w}>{w}</Text>
          ))}
        </View>
      ) : null}
      <View>
        <Text variant="heading">{t('shop.public.hours')}</Text>
        {WEEKDAYS.map((d) => (
          <View
            key={d}
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              columnGap: theme.space[3],
              minHeight: 40,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line,
            }}
          >
            <Text weight={d === today ? 700 : 400}>{t(`shop.hours.days.${d}`)}</Text>
            <Text
              weight={d === today ? 700 : 400}
              color={d === today ? 'ink' : 'inkMuted'}
              style={{ flexShrink: 1 }}
            >
              {(shop.openingHours[d] ?? [])
                .map((r) => `${clockLabel(r.open, language)} – ${clockLabel(r.close, language)}`)
                .join(', ') || t('shop.hours.closed')}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.store.policies')}</Text>
        <Text color="inkMuted">{t('v.store.policiesBody')}</Text>
      </View>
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
