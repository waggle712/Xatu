import type { DiscoverySort } from '@xatu/shared';
import { DISCOVERY_SORTS } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight, Map as MapIcon, Search } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OfflineBanner } from '../../components/States';
import { Press, SectionTitle } from '../../components/varor';
import { type Refine, useMakers } from './api';
import { useCategoriesNearby } from './categories';
import { ProductBrowser } from './ProductBrowser';
import { useBuyerLocation } from './useBuyerLocation';
import { CategoryTile, MakerCard, Rail } from './visuals';

/** Explore: the search box, a line of categories, what is on sale nearby, makers in between. */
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
        after={fromRow ? null : <Makers />}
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

/** One line of categories: photographed where something is on sale nearby, else its symbol. */
function Categories() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const { list } = useCategoriesNearby();
  if (list.length === 0) return null;
  return (
    <View style={{ gap: theme.space[1], paddingTop: theme.space[1] }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle
          title={t('v.home.categories')}
          action={t('v.seeAll')}
          onAction={() => router.push('/categories' as never)}
        />
      </View>
      <Rail>
        {list.map((c) => (
          <CategoryTile
            key={c.slug}
            slug={c.slug}
            label={c.label}
            photo={c.photo}
            quiet={c.products === 0}
            width={Math.round(84 * Math.min(1.4, Math.max(1, fontScale)))}
          />
        ))}
      </Rail>
    </View>
  );
}

/** After the first products: makers to look at, and the way to all of them. */
function Makers() {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useBuyerLocation();
  const featured = useMakers(location.point, { sort: 'featured' }).data ?? [];
  return (
    <View style={{ gap: theme.space[5], paddingTop: theme.space[3] }}>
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
          marginHorizontal: theme.space[4],
          paddingHorizontal: theme.space[4],
          paddingVertical: theme.space[2],
          borderRadius: theme.radius.md,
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
