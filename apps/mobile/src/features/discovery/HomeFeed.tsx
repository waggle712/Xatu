import type { FeedItem, HomeSectionKey } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Bell, ChevronDown, Heart, MapPin, Search, ShoppingBag, Store } from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Blend } from '../../components/Blend';
import { useNavScroll, useNavSpace } from '../../components/floatingNav';
import { LightStatusBar } from '../../components/LightStatusBar';
import { ErrorState, OfflineBanner } from '../../components/States';
import { Band, Press, SectionTitle, Skeleton, VarorLogo } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useFeatureFlag } from '../../lib/analytics';
import { useLaunch } from '../../lib/launch';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useSession } from '../../store/session';
import { useCollections } from '../collections/api';
import { CollectionShelf } from '../collections/CollectionShelf';
import { useFestivals } from '../festivals/api';
import { useServerFlag } from '../flags/api';
import { FreshRail } from '../fresh/FreshRail';
import {
  bannerHeight,
  HomeAnimation,
  type HomeAnimationHandle,
} from '../homeAnimation/HomeAnimation';
import { openSignedIn } from '../auth/afterSignIn';
import { useNotifications, useNotificationsEnabled } from '../notifications/api';
import { useBagCount, useCheckoutEnabled } from '../orders/api';
import { OrderAgainRow } from '../orders/OrderAgainRow';
import { reelsFromPages, useReelsFeed } from '../reels/api';
import { useDeviceId } from '../reels/deviceId';
import { ReelRail } from '../reels/ReelRail';
import { PlayCards } from '../play/PlayBand';
import { FestivalCard, GarlandStrip, openFestival, useFestivalsToday } from '../season/Festive';
import { useMyShop } from '../shop/api';
import { useSocialEnabled } from '../social/api';
import { useFeed, useHome } from './api';
import { useCategoriesNearby } from './categories';
import { Hero, useSlides } from './Hero';
import {
  gridSize,
  ProductRow,
  ProductTile,
  TileGrid,
  TileSkeletons,
  type TileProduct,
} from './ProductTile';
import { useRecentlyViewed } from './recentlyViewed';
import { useBuyerLocation } from './useBuyerLocation';
import { AllCategoriesTile, CategoryTile, MakerCard, Rail } from './visuals';

/** Categories in one line of the screen, the cut one included. */
const FULL_ROW = 5;

/** Of what is on sale nearby, before the other shelves. */
const PRODUCT_ROWS = 3;

/** Of those, what can be on the first screen. */
const ROWS_ON_SCREEN = 2;

/** The film opens first, then the rows under the first screen. */
const ROWS_AFTER_MS = 700;

/** Fewer than this is not worth a row of its own. */
const SHORT_ROW = 2;

/**
 * Home. A green top (the logo, where you are, search) and a white sheet under it: the film, the
 * categories, the festival of the day, what is on sale nearby, two small games, what is new, who
 * makes it, then the other rows. Every row
 * comes from what is really on sale nearby; a row with nothing behind it is not there at all. If
 * the rows cannot load, the plain list of nearby products still shows.
 */
export function HomeFeed() {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const animation = useRef<HomeAnimationHandle>(null);
  const { width, height, fontScale } = useWindowDimensions();
  const pageWidth = Math.min(width, 720);
  const contentWidth = pageWidth - theme.space[4] * 2;
  const location = useBuyerLocation();
  const home = useHome(location.point);
  const feed = useFeed(location.point, null);
  const { list: categories } = useCategoriesNearby();
  const pull = useRefreshByUser(async () => {
    await Promise.all([home.refetch(), feed.refetch()]);
  });
  const language = useSession((s) => s.language);
  const signedIn = useSession((s) => s.status === 'signedIn');
  const checkout = useCheckoutEnabled();
  // The film says 20% off. Before ordering opens it announces that offer, with the line below it.
  // Once people can pay, it needs its own switch: only when the bag really takes the 20% off.
  const animationFlag = useFeatureFlag('home_animation');
  const animationOn = !checkout || animationFlag;
  const freshToday = useServerFlag('fresh_today');
  const festivalsOn = useServerFlag('festival_preorders');
  const customRequests = useServerFlag('custom_requests');
  const festivals = useFestivals(festivalsOn && signedIn);
  const festival = festivals.data?.find((f) => f.openWindows > 0);
  const celebrated = useFestivalsToday();
  const play = useServerFlag('play');
  const viewed = useRecentlyViewed();
  const collections = useCollections();
  const reelsOn = useServerFlag('reels');
  const reels = useReelsFeed(location.point, useDeviceId(), reelsOn);
  // Only reels with something to buy in them.
  const shoppable = useMemo(
    () => reelsFromPages(reels.data?.pages ?? []).filter((r) => r.products.length > 0),
    [reels.data],
  );

  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  const makers = feed.data?.pages[0]?.makers ?? [];
  const slides = useSlides(
    home.data,
    makers,
    festival
      ? {
          slug: festival.slug,
          name: language === 'ta' ? festival.nameTa : festival.nameEn,
          makers: festival.openWindows,
        }
      : null,
  );
  const section = (key: HomeSectionKey) => home.data?.sections.find((s) => s.key === key)?.items;
  // The first products are on the page already: what is new shows the others.
  const { columns } = gridSize(contentWidth, true, fontScale);
  const homeProducts = columns * PRODUCT_ROWS;
  const first = items.slice(0, homeProducts);
  const justMade = section('new')?.filter((i) => !first.some((f) => f.id === i.id)) ?? [];
  // What is on sale. While that is less than a row, the other categories follow with their symbols.
  const live = categories.filter((c) => c.products);
  const tiles = live.length >= FULL_ROW ? live : categories;
  // Four and a half to a row: the cut one says that there are more. Larger text gets larger tiles.
  const tileWidth = Math.round(
    Math.min(88, (pageWidth - theme.space[4] - 4 * 14) / 4.5) *
      Math.min(1.4, Math.max(1, fontScale)),
  );
  const loading = home.isPending && feed.isPending;
  // What is below the first screen: a moment after the launch, or as soon as someone scrolls.
  const covered = useLaunch((s) => s.covered);
  const [whole, setWhole] = useState(!covered);
  useEffect(() => {
    if (covered || whole) return;
    const timer = setTimeout(() => setWhole(true), ROWS_AFTER_MS);
    return () => clearTimeout(timer);
  }, [covered, whole]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.plum }}>
      <LightStatusBar />
      <ScrollView
        stickyHeaderIndices={[1]}
        style={{ backgroundColor: theme.colors.surfaceRaised }}
        contentContainerStyle={{ paddingBottom: space }}
        {...navScroll}
        onScrollBeginDrag={() => setWhole(true)}
        onScroll={(e) => {
          navScroll.onScroll(e);
          animation.current?.scrolled(e.nativeEvent.contentOffset.y);
        }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <HomeTop
          place={
            location.area
              ? t(`v.location.area.${location.area}`)
              : location.point
                ? t('v.home.nearYou')
                : t('v.home.trichy')
          }
        />
        <View
          style={{
            backgroundColor: theme.colors.plum,
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[3],
          }}
        >
          <SearchButton />
        </View>

        {/* The green shows behind the sheet's round corners. */}
        <View style={{ backgroundColor: theme.colors.plum }}>
          <View
            style={{
              alignItems: 'center',
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
              backgroundColor: theme.colors.surfaceRaised,
            }}
          >
            {celebrated[0] ? (
              <View
                pointerEvents="none"
                style={{
                  alignSelf: 'stretch',
                  alignItems: 'center',
                  // Like the sheet, so nothing hangs over its round corners.
                  borderTopLeftRadius: theme.radius.xl,
                  borderTopRightRadius: theme.radius.xl,
                  overflow: 'hidden',
                }}
              >
                <GarlandStrip kind={celebrated[0].garland} width={pageWidth} />
              </View>
            ) : null}
            <View style={{ width: pageWidth }}>
              <View
                style={{
                  paddingHorizontal: theme.space[4],
                  paddingTop: celebrated[0] ? theme.space[1] : theme.space[4],
                  gap: theme.space[2],
                }}
              >
                {animationOn ? (
                  <HomeAnimation
                    ref={animation}
                    width={contentWidth}
                    height={bannerHeight(contentWidth, height)}
                  />
                ) : null}
                {checkout ? null : (
                  <Text
                    variant="caption"
                    weight={600}
                    color="brand"
                    style={{ textAlign: 'center' }}
                  >
                    {t('v.home.offerFrom')}
                  </Text>
                )}
                <OfflineBanner />
              </View>

              {loading ? (
                <HomeSkeleton width={contentWidth} />
              ) : home.isError && feed.isError && !home.data && items.length === 0 ? (
                <ErrorState
                  message={errorMessage(home.error, t)}
                  onRetry={() => {
                    void home.refetch();
                    void feed.refetch();
                  }}
                />
              ) : (
                <>
                  {tiles.length > 0 ? (
                    <View style={{ paddingTop: theme.space[4], paddingBottom: theme.space[1] }}>
                      <Rail gap={14}>
                        {tiles.map((c) => (
                          <CategoryTile
                            key={c.slug}
                            slug={c.slug}
                            label={c.label}
                            photo={c.photo}
                            width={tileWidth}
                            round
                          />
                        ))}
                        <AllCategoriesTile width={tileWidth} round />
                      </Rail>
                    </View>
                  ) : null}

                  {celebrated.length > 0 ? (
                    <View
                      style={{
                        paddingHorizontal: theme.space[4],
                        paddingVertical: theme.space[3],
                        gap: theme.space[3],
                      }}
                    >
                      {celebrated.map((f) => (
                        <FestivalCard
                          key={f.id}
                          festival={f}
                          onPress={() => openFestival(f.id, 'home')}
                        />
                      ))}
                    </View>
                  ) : null}

                  {first.length > 0 ? (
                    <Shelf title={t('v.home.nearby')} tone="plain">
                      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[4] }}>
                        <TileGrid
                          items={whole ? first : first.slice(0, columns * ROWS_ON_SCREEN)}
                          width={contentWidth}
                          source="feed"
                          dense
                        />
                        {items.length > homeProducts || feed.hasNextPage ? (
                          <Button
                            variant="secondary"
                            label={t('v.home.allNearby')}
                            onPress={() => router.navigate('/discover?sort=nearest' as never)}
                          />
                        ) : null}
                      </View>
                    </Shelf>
                  ) : null}

                  {whole ? (
                    <>
                      {play ? (
                        <Shelf title={t('play.title')}>
                          <View style={{ paddingHorizontal: theme.space[4] }}>
                            <PlayCards items={items} width={contentWidth} />
                          </View>
                        </Shelf>
                      ) : null}
                      <TileRail
                        section="new"
                        items={justMade.length >= SHORT_ROW ? justMade : undefined}
                        onAll={() => router.navigate('/discover?sort=newest' as never)}
                      />
                      {makers.length > 0 ? (
                        <Shelf
                          title={t('v.home.makersNear')}
                          tone="plain"
                          onAll={() => router.push('/makers' as never)}
                        >
                          <Rail>
                            {makers.slice(0, 10).map((m) => (
                              <MakerCard key={m.handle} maker={m} />
                            ))}
                          </Rail>
                        </Shelf>
                      ) : null}

                      {freshToday ? <FreshRail point={location.point} /> : null}
                      {checkout ? <OrderAgainRow source="home" /> : null}

                      <ReelRail
                        title={t('reels.homeRow')}
                        reels={shoppable.slice(0, 10)}
                        onAll={() => router.navigate('/reels' as never)}
                      />
                      {/* Other slides (fresh data, another language) start again from the first one. */}
                      <Hero
                        key={slides.map((s) => s.key).join()}
                        slides={slides}
                        width={pageWidth}
                      />
                      <Popular items={section('popular')} />
                      <CollectionShelf
                        title={t('collections.home')}
                        collections={collections.data?.slice(0, 2)}
                        width={pageWidth}
                      />

                      <TileRail
                        section="personalised"
                        tone="rosy"
                        items={section('personalised')}
                      />
                      <TileRail
                        section="loved"
                        items={section('loved')}
                        onAll={() => router.navigate('/discover?sort=rating' as never)}
                      />
                      <TileRail
                        section="budget"
                        tone="plain"
                        items={section('budget')}
                        onAll={() =>
                          router.navigate('/discover?maxPaise=29900&sort=price_low' as never)
                        }
                      />

                      {viewed.length >= 2 ? (
                        <Shelf title={t('v.home.viewed')}>
                          <Rail>
                            {viewed.map((item, i) => (
                              <ProductTile
                                key={item.id}
                                item={item}
                                width={120}
                                position={i}
                                source="feed"
                              />
                            ))}
                          </Rail>
                        </Shelf>
                      ) : null}

                      {customRequests && signedIn ? (
                        <Band tone="moss">
                          <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
                            <SectionTitle title={t('custom.home.title')} />
                            <Text>{t('custom.home.body')}</Text>
                            <Button
                              label={t('custom.home.cta')}
                              onPress={() => router.push('/custom/new' as never)}
                            />
                          </View>
                        </Band>
                      ) : null}

                      <SellBand />
                    </>
                  ) : null}
                </>
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** The dark green top: the logo, where, notifications and bag. It scrolls away. */
function HomeTop({ place }: { place: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const alerts = useNotificationsEnabled() && signedIn;
  const inbox = useNotifications();
  const bag = useBagCount();
  const checkout = useCheckoutEnabled();
  const social = useSocialEnabled();
  const reels = useServerFlag('reels');
  const fg = theme.colors.onPlum;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.plum,
        gap: theme.space[2],
        paddingLeft: theme.space[4],
        paddingRight: theme.space[1],
        minHeight: 56,
      }}
    >
      {/* Keeps the green when the page is pulled down past its top. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: '100%',
          height: 600,
          backgroundColor: theme.colors.plum,
        }}
      />
      <VarorLogo layout="row" height={36} onDark />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('v.home.locationLabel')}, ${place}`}
        onPress={() => router.push('/location' as never)}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: 4,
          minHeight: 48,
        }}
      >
        <MapPin size={17} strokeWidth={2.2} color={theme.colors.coral} />
        <Text
          variant="heading"
          color="onPlum"
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}
          style={{ flexShrink: 1 }}
        >
          {place}
        </Text>
        <ChevronDown size={18} strokeWidth={2.2} color={fg} />
      </Pressable>
      {/* Only while the bar below has no place for the wishlist (see visibleTabs). */}
      {reels && social && checkout ? (
        <TopIcon
          label={t('v.wishlist.title')}
          icon={<Heart size={23} strokeWidth={1.9} color={fg} />}
          onPress={() => router.navigate('/wishlist' as never)}
        />
      ) : null}
      {alerts ? (
        <TopIcon
          label={t('notifications.title')}
          badge={inbox.data?.unread}
          icon={<Bell size={23} strokeWidth={1.9} color={fg} />}
          onPress={() => router.push('/notifications' as never)}
        />
      ) : null}
      {checkout ? (
        <TopIcon
          label={t('bag.open')}
          badge={bag}
          icon={<ShoppingBag size={23} strokeWidth={1.9} color={fg} />}
          onPress={() => openSignedIn('/bag', 'buy')}
        />
      ) : null}
    </View>
  );
}

function TopIcon({
  icon,
  label,
  badge,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  badge?: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge}` : label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {icon}
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: 4,
            right: 3,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.coral,
          }}
        >
          <Text
            variant="caption"
            weight={700}
            color="onCoral"
            maxFontSizeMultiplier={1.1}
            style={{ lineHeight: 15 }}
          >
            {badge > 99 ? '99+' : String(badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function SearchButton() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel={t('v.search.placeholder')}
      onPress={() => router.push('/search' as never)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        minHeight: 48,
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      <Search size={20} strokeWidth={2.2} color={theme.colors.brand} />
      <Text color="inkMuted" numberOfLines={1} style={{ flex: 1 }}>
        {t('v.search.placeholder')}
      </Text>
    </Pressable>
  );
}

/** One band of Home: a heading and what is on the shelf. */
function Shelf({
  title,
  subtitle,
  onAll,
  tone,
  children,
}: {
  title: string;
  subtitle?: string;
  onAll?: () => void;
  tone?: 'raised' | 'plain' | 'rosy';
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const tinted = tone === 'plain' || tone === 'rosy';
  return (
    <Band
      tone={tone}
      style={
        tinted
          ? {
              paddingTop: theme.space[6],
              paddingBottom: theme.space[8],
              ...(tone === 'plain' && { backgroundColor: theme.colors.surface }),
            }
          : // The sheet is white already; a white band would cover its round corners.
            { backgroundColor: 'transparent' }
      }
    >
      {/* A tinted row grows out of the white sheet and goes back into it. */}
      {tinted ? (
        <>
          <Blend color={theme.colors.surfaceRaised} size={theme.space[6]} from="top" />
          <Blend color={theme.colors.surfaceRaised} size={theme.space[8]} from="bottom" />
        </>
      ) : null}
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle title={title} subtitle={subtitle} action={t('v.seeAll')} onAction={onAll} />
      </View>
      {children}
    </Band>
  );
}

function TileRail({
  section,
  items,
  onAll,
  tone,
}: {
  section: HomeSectionKey;
  items: FeedItem[] | undefined;
  onAll?: () => void;
  tone?: 'raised' | 'plain' | 'rosy';
}) {
  const { t } = useTranslation();
  if (!items) return null;
  return (
    <Shelf
      title={t(`v.home.section.${section}.title`)}
      subtitle={t(`v.home.section.${section}.body`)}
      onAll={onAll}
      tone={tone}
    >
      <Rail>
        {items.map((item, i) => (
          <ProductTile key={item.id} item={item} width={122} position={i} source="feed" />
        ))}
      </Rail>
    </Shelf>
  );
}

/** The most ordered product large, the next ones as lines beside it, three to a column. */
function Popular({ items }: { items: TileProduct[] | undefined }) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!items) return null;
  const [first, ...rest] = items;
  const columns = [];
  for (let i = 0; i < rest.length; i += 3) columns.push(rest.slice(i, i + 3));
  return (
    <Shelf title={t('v.home.section.popular.title')} subtitle={t('v.home.section.popular.body')}>
      <Rail gap={theme.space[4]}>
        <ProductTile item={first!} width={216} position={0} source="feed" />
        {columns.map((column, i) => (
          <View key={i} style={{ width: 252, gap: theme.space[3] }}>
            {column.map((item, j) => (
              <ProductRow key={item.id} item={item} position={1 + i * 3 + j} source="feed" />
            ))}
          </View>
        ))}
      </Rail>
    </Shelf>
  );
}

/** For people who make things themselves: their shop, or how to open one. */
function SellBand() {
  const { t } = useTranslation();
  const theme = useTheme();
  const sellerOnboarding = useFeatureFlag('seller_onboarding');
  const signedIn = useSession((s) => s.status === 'signedIn');
  const shop = useMyShop();
  if ((signedIn && !shop.isSuccess) || (!shop.data && !sellerOnboarding)) return null;
  const mine = shop.data;
  return (
    <Band tone="dark" style={{ paddingVertical: theme.space[6] }}>
      <Press
        accessibilityRole="link"
        accessibilityLabel={mine ? t('v.maker.title') : t('v.home.sellTitle')}
        onPress={() => router.push((mine ? '/shop' : '/create') as never)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[4],
          paddingHorizontal: theme.space[4],
        }}
      >
        <Store size={34} strokeWidth={1.6} color={theme.colors.coral} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" color="onPlum">
            {mine ? mine.businessName : t('v.home.sellTitle')}
          </Text>
          <Text color="onPlum">{mine ? t('v.maker.title') : t('v.home.sellBody')}</Text>
        </View>
      </Press>
    </Band>
  );
}

function HomeSkeleton({ width }: { width: number }) {
  const theme = useTheme();
  return (
    <View style={{ paddingTop: theme.space[5], gap: theme.space[5] }}>
      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[5] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={72} width={72} radius={36} />
          ))}
        </View>
        <Skeleton height={22} width="45%" />
        <TileSkeletons width={width} count={6} dense />
      </View>
    </View>
  );
}
