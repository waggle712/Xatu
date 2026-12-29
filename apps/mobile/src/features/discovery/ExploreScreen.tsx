import type { DiscoverySort } from '@xatu/shared';
import { DISCOVERY_SORTS } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight, Map as MapIcon, Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OfflineBanner } from '../../components/States';
import { Press } from '../../components/varor';
import { useSession } from '../../store/session';
import { useCategories } from '../shop/api';
import { type Refine, useHome, useMakers } from './api';
import { ProductBrowser } from './ProductBrowser';
import { useBuyerLocation } from './useBuyerLocation';
import { CategoryTile, MakerCard, Rail } from './visuals';

/** Explore: the search box, every category, the makers, then everything on sale nearby. */
export function ExploreScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const params = useLocalSearchParams<{ sort?: string; maxPaise?: string }>();
  // Opened from "See all" on Home: the same order and price limit as that row.
  const initial: Refine = {
    sort: (DISCOVERY_SORTS as readonly string[]).includes(params.sort ?? '')
      ? (params.sort as DiscoverySort)
      : undefined,
    maxPaise: Number(params.maxPaise) > 0 ? Number(params.maxPaise) : undefined,
  };
  const fromRow = !!(params.sort || params.maxPaise);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ProductBrowser
        key={`${params.sort ?? ''}:${params.maxPaise ?? ''}`}
        initial={initial}
        top={(filterButton) => (
          <View style={{ paddingHorizontal: theme.space[4], paddingVertical: theme.space[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: -12 }}>
              <Pressable
                accessibilityRole="search"
                accessibilityLabel={t('v.search.placeholder')}
                onPress={() => router.push('/search' as never)}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[3],
                  minHeight: 50,
                  paddingHorizontal: theme.space[4],
                  borderRadius: theme.radius.md,
                  borderWidth: 1.5,
                  borderColor: theme.colors.brand,
                  backgroundColor: theme.colors.surfaceRaised,
                }}
              >
                <Search size={20} strokeWidth={2.2} color={theme.colors.brand} />
                <Text color="inkMuted" numberOfLines={1} style={{ flex: 1 }}>
                  {t('v.search.placeholder')}
                </Text>
              </Pressable>
              {filterButton}
            </View>
            <OfflineBanner />
          </View>
        )}
        header={fromRow ? null : <Categories />}
        title={
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <Text variant="title" accessibilityRole="header">
              {t('v.home.nearby')}
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

/** Every category: photographed where something is on sale nearby, its symbol where not yet. */
function Categories() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const language = useSession((s) => s.language);
  const location = useBuyerLocation();
  const categories = useCategories();
  const home = useHome(location.point);
  const featured = useMakers(location.point, { sort: 'featured' }).data ?? [];
  const live = new Map((home.data?.categories ?? []).map((c) => [c.slug, c]));
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const tile = Math.floor((contentWidth - 12 * 2) / 3);
  // What can be bought nearby first.
  const list = [...(categories.data ?? [])].sort(
    (a, b) => Number(live.has(b.slug)) - Number(live.has(a.slug)),
  );
  return (
    <View style={{ gap: theme.space[5], paddingTop: theme.space[3] }}>
      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
        <Text variant="title" accessibilityRole="header">
          {t('v.explore.categories')}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            columnGap: 12,
            rowGap: theme.space[4],
          }}
        >
          {list.map((c) => {
            const here = live.get(c.slug);
            return (
              <CategoryTile
                key={c.slug}
                slug={c.slug}
                label={language === 'ta' ? c.nameTa : c.nameEn}
                photo={here?.photo ?? null}
                detail={
                  here
                    ? t('v.home.makerProducts', { count: here.liveProducts })
                    : home.isSuccess
                      ? t('v.explore.noneYet')
                      : ' '
                }
                width={tile}
                quiet={home.isSuccess && !here}
              />
            );
          })}
        </View>
      </View>
      {featured.length > 2 ? (
        <View style={{ gap: theme.space[3] }}>
          <Text
            variant="title"
            accessibilityRole="header"
            style={{ paddingHorizontal: theme.space[4] }}
          >
            {t('v.explore.featuredMakers')}
          </Text>
          <Rail>
            {featured.slice(0, 10).map((m) => (
              <MakerCard key={m.handle} maker={m} width={200} />
            ))}
          </Rail>
        </View>
      ) : null}
      <Press
        accessibilityRole="link"
        onPress={() => router.push('/makers' as never)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          minHeight: 64,
          paddingHorizontal: theme.space[4],
          backgroundColor: theme.colors.midnightSoft,
        }}
      >
        <MapIcon size={24} strokeWidth={1.8} color={theme.colors.midnight} />
        <View style={{ flex: 1 }}>
          <Text variant="heading" color="midnight">
            {t('v.home.makersNear')}
          </Text>
          <Text variant="caption" color="midnight">
            {t('v.explore.makersBody')}
          </Text>
        </View>
        <ChevronRight size={22} color={theme.colors.midnight} />
      </Press>
    </View>
  );
}
