import { type FeedItem, givenName } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ArrowRight, Bell, ChevronDown, MapPin, Search, ShoppingBag } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorState, OfflineBanner } from '../../components/States';
import {
  Card,
  IconButton,
  Press,
  Rise,
  SectionTitle,
  Skeleton,
  Skyline,
  VarorLogo,
} from '../../components/varor';
import { productExtras } from '../../demo/extras';
import { DEMO_IMAGES, type DemoImageKey } from '../../demo/images';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useSession } from '../../store/session';
import { useFestivals } from '../festivals/api';
import { useServerFlag } from '../flags/api';
import { FreshRail } from '../fresh/FreshRail';
import { OrderAgainRow } from '../orders/OrderAgainRow';
import { useNotifications } from '../notifications/api';
import { useBagCount, useCheckoutEnabled } from '../orders/api';
import { useCategories } from '../shop/api';
import { useFeed } from './api';
import { ProductTile, TileGrid } from './ProductTile';
import { useBuyerLocation } from './useBuyerLocation';
import { CategoryTile, MakerCard } from './visuals';

const SLIDES: { key: string; image: DemoImageKey; to: string }[] = [
  { key: 'handmade', image: 'i-still-life-1', to: '/discover' },
  { key: 'fresh', image: 'i-still-life-2', to: '/discover?category=cakes' },
  { key: 'sell', image: 'i-still-life-3', to: '/create' },
];

/** Home: greeting, search, hero, categories, makers near you, fresh today, trending. */
export function HomeFeed() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 600) - theme.space[4] * 2;
  const location = useBuyerLocation();
  const categories = useCategories();
  const feed = useFeed(location.point, null);
  const pull = useRefreshByUser(feed.refetch);
  const user = useSession((s) => s.user);
  const language = useSession((s) => s.language);
  const inbox = useNotifications();
  const bag = useBagCount();
  const checkout = useCheckoutEnabled();
  const freshToday = useServerFlag('fresh_today');
  const customRequests = useServerFlag('custom_requests');
  const festivalsOn = useServerFlag('festival_preorders');
  const signedIn = useSession((s) => s.status === 'signedIn');
  const festivals = useFestivals(festivalsOn && signedIn);
  const nextFestival = festivals.data?.find((f) => f.openWindows > 0);

  const pages = feed.data?.pages ?? [];
  const items = useMemo(() => pages.flatMap((p) => p.items), [pages]);
  const makers = pages[0]?.makers ?? [];
  const fresh = pick(items, (x) => !!productExtras(x.id)?.freshToday, 0, 6);
  const trending = pick(items, (x) => !!productExtras(x.id)?.trending, 6, 6);
  const firstName = givenName(user?.name);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: theme.space[2],
          paddingBottom: theme.space[8],
          gap: theme.space[6],
        }}
        refreshControl={<RefreshControl {...pull} />}
      >
        {/* Greeting and actions */}
        <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[4] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
            <VarorLogo layout="emblem" height={40} />
            <View style={{ flex: 1 }}>
              <Text variant="heading" numberOfLines={1} accessibilityRole="header">
                {firstName ? t('v.home.hello', { name: firstName }) : t('v.home.helloThere')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('v.home.locationLabel')}
                onPress={() => router.push('/location' as never)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 28 }}
              >
                <MapPin size={14} color={theme.colors.coral} />
                <Text variant="caption" color="inkMuted" numberOfLines={1}>
                  {location.point ? t('v.home.nearYou') : t('v.home.trichy')}
                </Text>
                <ChevronDown size={14} color={theme.colors.inkMuted} />
              </Pressable>
            </View>
            <IconButton
              label={t('notifications.title')}
              badge={inbox.data?.unread}
              icon={<Bell size={22} strokeWidth={1.8} color={theme.colors.ink} />}
              onPress={() => router.push('/notifications' as never)}
            />
            {checkout ? (
              <IconButton
                label={bag > 0 ? t('bag.openWithCount', { count: bag }) : t('bag.open')}
                badge={bag}
                icon={<ShoppingBag size={22} strokeWidth={1.8} color={theme.colors.ink} />}
                onPress={() => router.push('/bag')}
              />
            ) : null}
          </View>

          <Pressable
            accessibilityRole="search"
            accessibilityLabel={t('v.search.placeholder')}
            onPress={() => router.navigate('/discover?focus=1' as never)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
              minHeight: 52,
              paddingHorizontal: theme.space[4],
              borderRadius: theme.radius.pill,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.surfaceRaised,
            }}
          >
            <Search size={20} color={theme.colors.inkMuted} />
            <Text color="inkMuted" numberOfLines={1} style={{ flex: 1 }}>
              {t('v.search.placeholder')}
            </Text>
          </Pressable>
          <OfflineBanner />
        </View>

        {freshToday ? <FreshRail point={location.point} /> : null}
        {checkout ? <OrderAgainRow source="home" /> : null}
        {festivalsOn && signedIn && nextFestival ? (
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <Press
              accessibilityRole="link"
              onPress={() => router.push(`/festivals/${nextFestival.slug}` as never)}
            >
              <Card tone="coral" style={{ gap: theme.space[1] }}>
                <Text variant="heading">
                  {t('festival.banner', {
                    name: language === 'ta' ? nextFestival.nameTa : nextFestival.nameEn,
                  })}
                </Text>
                <Text>{t('festival.makers', { count: nextFestival.openWindows })}</Text>
              </Card>
            </Press>
          </View>
        ) : null}
        {customRequests && signedIn ? (
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <Card style={{ gap: theme.space[2] }}>
              <Text variant="heading">{t('custom.home.title')}</Text>
              <Text color="inkMuted">{t('custom.home.body')}</Text>
              <Button
                variant="tonal"
                label={t('custom.home.cta')}
                onPress={() => router.push('/custom/new' as never)}
              />
            </Card>
          </View>
        ) : null}

        <Hero width={contentWidth} />

        {/* Categories */}
        <View style={{ gap: theme.space[3] }}>
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <SectionTitle
              title={t('v.home.categories')}
              action={t('v.seeAll')}
              onAction={() => router.navigate('/discover')}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
          >
            {(categories.data ?? []).map((c) => (
              <CategoryTile
                key={c.slug}
                slug={c.slug}
                label={language === 'ta' ? c.nameTa : c.nameEn}
                selected={false}
                onPress={() => router.navigate(`/discover?category=${c.slug}` as never)}
              />
            ))}
          </ScrollView>
        </View>

        {feed.isPending ? (
          <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
            <Skeleton height={24} width="50%" />
            <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
              <Skeleton height={220} width="48%" radius={24} />
              <Skeleton height={220} width="48%" radius={24} />
            </View>
          </View>
        ) : feed.isError && items.length === 0 ? (
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <ErrorState message={errorMessage(feed.error, t)} onRetry={() => void feed.refetch()} />
          </View>
        ) : (
          <>
            {makers.length > 0 ? (
              <Rise index={1} style={{ gap: theme.space[3] }}>
                <View style={{ paddingHorizontal: theme.space[4] }}>
                  <SectionTitle title={t('v.home.makersNear')} />
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}
                >
                  {makers.slice(0, 8).map((m) => (
                    <MakerCard key={m.handle} maker={m} />
                  ))}
                </ScrollView>
              </Rise>
            ) : null}

            {!freshToday && fresh.length > 0 ? (
              <Rise index={2} style={{ gap: theme.space[3] }}>
                <View style={{ paddingHorizontal: theme.space[4] }}>
                  <SectionTitle
                    title={t('v.home.fresh')}
                    action={t('v.seeAll')}
                    onAction={() => router.navigate('/discover')}
                  />
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}
                >
                  {fresh.map((item, i) => (
                    <ProductTile key={item.id} item={item} width={168} position={i} source="feed" />
                  ))}
                </ScrollView>
              </Rise>
            ) : null}

            <Rise index={3} style={{ paddingHorizontal: theme.space[4] }}>
              <SupportBanner />
            </Rise>

            {trending.length > 0 ? (
              <Rise index={4} style={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}>
                <SectionTitle
                  title={t('v.home.trending')}
                  action={t('v.seeAll')}
                  onAction={() => router.navigate('/discover')}
                />
                <TileGrid items={trending} width={contentWidth} source="feed" />
              </Rise>
            ) : null}
          </>
        )}
        <Skyline height={86} variant="line" />
      </ScrollView>
    </SafeAreaView>
  );
}

/** Items matching a flag first; falls back to a slice so real builds still fill the section. */
function pick(
  items: FeedItem[],
  flag: (x: FeedItem) => boolean,
  from: number,
  n: number,
): FeedItem[] {
  const flagged = items.filter(flag);
  if (flagged.length >= 2) return flagged.slice(0, n);
  return items.slice(from, from + n);
}

/** Auto-advancing hero cards with dots. Pauses while touched. */
function Hero({ width }: { width: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const touching = useRef(false);
  const step = width + theme.space[3];
  useEffect(() => {
    const id = setInterval(() => {
      if (touching.current) return;
      setIndex((i) => {
        const next = (i + 1) % SLIDES.length;
        ref.current?.scrollTo({ x: next * step, animated: true });
        return next;
      });
    }, 5000);
    return () => clearInterval(id);
  }, [step]);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    touching.current = false;
    setIndex(Math.round(e.nativeEvent.contentOffset.x / step));
  };
  return (
    <View style={{ gap: theme.space[2] }}>
      <ScrollView
        ref={ref}
        horizontal
        decelerationRate="fast"
        snapToInterval={step}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}
        onScrollBeginDrag={() => (touching.current = true)}
        onMomentumScrollEnd={onEnd}
      >
        {SLIDES.map((s, i) => (
          <Press
            key={s.key}
            accessibilityRole="button"
            accessibilityLabel={`${t(`v.hero.${s.key}.title`)}. ${t(`v.hero.${s.key}.cta`)}`}
            onPress={() => router.navigate(s.to as never)}
            style={{
              width,
              height: 176,
              borderRadius: theme.radius.lg,
              overflow: 'hidden',
              backgroundColor: i === 2 ? theme.colors.marigold : theme.colors.sageSoft,
            }}
          >
            <Image
              source={DEMO_IMAGES[s.image]}
              style={{ position: 'absolute', right: -20, top: 0, bottom: 0, width: width * 0.62 }}
              contentFit="cover"
              accessible={false}
            />
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: width * 0.62,
                backgroundColor: i === 2 ? theme.colors.marigold : theme.colors.sageSoft,
                opacity: 0.94,
                borderTopRightRadius: 120,
                borderBottomRightRadius: 120,
              }}
            />
            <View
              style={{
                position: 'absolute',
                left: theme.space[4],
                top: theme.space[4],
                bottom: theme.space[4],
                width: width * 0.52,
                justifyContent: 'space-between',
              }}
            >
              <View style={{ gap: 4 }}>
                <Text
                  variant="title"
                  color={i === 2 ? 'onMarigold' : 'brand'}
                  numberOfLines={3}
                  maxFontSizeMultiplier={1.3}
                >
                  {t(`v.hero.${s.key}.title`)}
                </Text>
                <Text
                  variant="caption"
                  color={i === 2 ? 'onMarigold' : 'inkMuted'}
                  numberOfLines={2}
                  maxFontSizeMultiplier={1.3}
                >
                  {t(`v.hero.${s.key}.body`)}
                </Text>
              </View>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  alignSelf: 'flex-start',
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                  backgroundColor: i === 2 ? theme.colors.onMarigold : theme.colors.marigold,
                }}
              >
                <Text
                  variant="caption"
                  style={{
                    color: i === 2 ? theme.colors.marigold : theme.colors.onMarigold,
                    fontFamily: 'HindMadurai_600SemiBold',
                  }}
                >
                  {t(`v.hero.${s.key}.cta`)}
                </Text>
                <ArrowRight
                  size={14}
                  color={i === 2 ? theme.colors.marigold : theme.colors.onMarigold}
                />
              </View>
            </View>
          </Press>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }} accessible={false}>
        {SLIDES.map((s, i) => (
          <View
            key={s.key}
            style={{
              width: i === index ? 20 : 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: i === index ? theme.colors.brand : theme.colors.taupe,
            }}
          />
        ))}
      </View>
    </View>
  );
}

function SupportBanner() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Card tone="sage" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="title" color="brand">
          {t('v.home.supportTitle')}
        </Text>
        <Text variant="caption" color="inkMuted">
          {t('v.home.supportBody')}
        </Text>
      </View>
      <Image
        source={DEMO_IMAGES['i-support-makers']}
        style={{ width: 96, height: 84 }}
        contentFit="contain"
        accessible={false}
      />
    </Card>
  );
}
