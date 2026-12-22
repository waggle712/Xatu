import { type FeedItem, normaliseQuery } from '@xatu/shared';
import { Chip, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { ArrowUpDown, Clock, MapPin, Search, Star, X, Zap } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../../components/States';
import { Rise, Skeleton } from '../../components/varor';
import { DEMO_MODE } from '../../demo/config';
import { makerExtras, productExtras } from '../../demo/extras';
import { DEMO_IMAGES } from '../../demo/images';
import { track } from '../../lib/analytics';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useSession } from '../../store/session';
import { useCategories } from '../shop/api';
import { useFeed, useSearch } from './api';
import { TileGrid } from './ProductTile';
import { addRecent, clearRecent, readRecent } from './recentSearches';
import { useBuyerLocation } from './useBuyerLocation';
import { CategoryTile } from './visuals';

type Sort = 'popular' | 'nearest' | 'priceLow' | 'priceHigh';
const SORTS: Sort[] = ['popular', 'nearest', 'priceLow', 'priceHigh'];

/** Discover: search (Tamil and English), category tiles, quick filters, sort and a grid. */
export function SearchScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const params = useLocalSearchParams<{ category?: string; focus?: string }>();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 600) - theme.space[4] * 2;
  const language = useSession((s) => s.language);
  const location = useBuyerLocation();
  const categories = useCategories();
  const [category, setCategory] = useState<string | null>(params.category ?? null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [near, setNear] = useState(false);
  const [fast, setFast] = useState(false);
  const [top, setTop] = useState(false);
  const [sort, setSort] = useState<Sort>('popular');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const feed = useFeed(location.point, category);
  const search = useSearch(q, location.point);
  const active = q ? search : feed;
  const pull = useRefreshByUser(active.refetch);

  // Opened from Home with a category or "focus the search box".
  useEffect(() => {
    if (params.category) setCategory(params.category);
  }, [params.category]);
  useEffect(() => {
    if (params.focus) setTimeout(() => input.current?.focus(), 250);
  }, [params.focus]);
  useEffect(() => {
    void readRecent().then(setRecent);
  }, []);
  // Search 400 ms after typing stops.
  useEffect(() => {
    const next = normaliseQuery(text);
    const timer = setTimeout(() => setQ(next), 400);
    return () => clearTimeout(timer);
  }, [text]);

  const pages = (active.data?.pages ?? []) as { items: FeedItem[]; terms?: string[] }[];
  const raw = useMemo(() => pages.flatMap((p) => p.items), [pages]);
  const items = useMemo(() => {
    // Search has no category parameter; narrow results by category where the data says it.
    let list =
      q && category
        ? raw.filter((x) => (productExtras(x.id)?.category ?? category) === category)
        : raw;
    if (near) list = list.filter((x) => x.distanceKm <= 10);
    if (fast) list = list.filter((x) => makerExtras(x.maker.handle)?.localDelivery ?? true);
    if (top) list = list.filter((x) => (productExtras(x.id)?.rating ?? 5) >= 4.8);
    const sorted = [...list];
    if (sort === 'nearest') sorted.sort((a, b) => a.distanceKm - b.distanceKm);
    if (sort === 'priceLow') sorted.sort((a, b) => a.fromPricePaise - b.fromPricePaise);
    if (sort === 'priceHigh') sorted.sort((a, b) => b.fromPricePaise - a.fromPricePaise);
    if (sort === 'popular')
      sorted.sort(
        (a, b) => (productExtras(b.id)?.reviews ?? 0) - (productExtras(a.id)?.reviews ?? 0),
      );
    return sorted;
  }, [raw, q, category, near, fast, top, sort]);
  const terms = pages[0]?.terms ?? [];
  const extraTerms = terms.filter((term) => term !== q);

  // One event per finished search (never the words, only their length).
  const reported = useRef<string | null>(null);
  useEffect(() => {
    const firstPage = search.data?.pages[0];
    if (!q || !firstPage || reported.current === q) return;
    reported.current = q;
    track('search_performed', {
      query_length: q.length,
      results: firstPage.items.length,
      transliterated: firstPage.terms.length > 1,
    });
    if (firstPage.items.length > 0) void addRecent(q).then(setRecent);
  }, [search.data, q]);

  const chooseSort = () =>
    Alert.alert(t('v.sort.title'), undefined, [
      ...SORTS.map((s) => ({
        text: (s === sort ? '✓ ' : '') + t(`v.sort.${s}`),
        onPress: () => setSort(s),
      })),
      { text: t('v.cancel'), style: 'cancel' as const },
    ]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: theme.space[8], gap: theme.space[4] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <View
          style={{
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[3],
            gap: theme.space[4],
          }}
        >
          <View style={{ minHeight: 96, justifyContent: 'center' }}>
            <Image
              source={DEMO_IMAGES['p-money-plant']}
              style={{
                position: 'absolute',
                right: -16,
                top: -12,
                width: 130,
                height: 108,
                borderBottomLeftRadius: 60,
                opacity: theme.scheme === 'dark' ? 0.5 : 0.9,
              }}
              contentFit="cover"
              accessible={false}
            />
            <Text variant="display" accessibilityRole="header">
              {t('discover.title')}
            </Text>
            <Text color="inkMuted" style={{ maxWidth: '62%' }}>
              {t('v.discover.subtitle')}
            </Text>
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[2],
              minHeight: 52,
              paddingLeft: theme.space[4],
              borderRadius: theme.radius.pill,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.surfaceRaised,
            }}
          >
            <Search size={20} strokeWidth={1.8} color={theme.colors.inkMuted} />
            <TextInput
              ref={input}
              value={text}
              onChangeText={setText}
              placeholder={t('v.search.placeholder')}
              placeholderTextColor={theme.colors.inkMuted}
              accessibilityLabel={t('v.search.placeholder')}
              returnKeyType="search"
              autoCorrect={false}
              maxLength={60}
              style={{
                flex: 1,
                fontSize: 16,
                minHeight: 48,
                color: theme.colors.ink,
                fontFamily: 'HindMadurai_500Medium',
              }}
            />
            {text ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('discover.clear')}
                onPress={() => {
                  setText('');
                  input.current?.focus();
                }}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={20} strokeWidth={1.75} color={theme.colors.inkMuted} />
              </Pressable>
            ) : null}
          </View>
          <OfflineBanner />
        </View>

        {!q && !text && recent.length > 0 ? (
          <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[1] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text variant="label" color="inkMuted" style={{ flex: 1 }}>
                {t('discover.recent')}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void clearRecent().then(() => setRecent([]))}
                style={{
                  minHeight: 48,
                  justifyContent: 'center',
                  paddingHorizontal: theme.space[2],
                }}
              >
                <Text variant="label" color="brand">
                  {t('discover.clearRecent')}
                </Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
              {recent.slice(0, 6).map((term) => (
                <Chip
                  key={term}
                  label={term}
                  icon={(c) => <Clock size={14} color={c} />}
                  onPress={() => setText(term)}
                />
              ))}
            </View>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="radiogroup"
          contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
        >
          <CategoryTile
            slug={null}
            label={t('v.all')}
            selected={category === null}
            onPress={() => setCategory(null)}
            size={72}
          />
          {(categories.data ?? []).map((c) => (
            <CategoryTile
              key={c.slug}
              slug={c.slug}
              size={72}
              label={language === 'ta' ? c.nameTa : c.nameEn}
              selected={category === c.slug}
              onPress={() => setCategory(category === c.slug ? null : c.slug)}
            />
          ))}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
        >
          <Chip
            label={t('v.filter.near')}
            selected={near}
            onPress={() => setNear(!near)}
            icon={(c) => <MapPin size={16} color={c} />}
          />
          {/* Real search results carry no delivery speed or rating yet: demo only. */}
          {DEMO_MODE ? (
            <>
              <Chip
                label={t('v.filter.fast')}
                selected={fast}
                onPress={() => setFast(!fast)}
                icon={(c) => <Zap size={16} color={c} />}
              />
              <Chip
                label={t('v.filter.top')}
                selected={top}
                onPress={() => setTop(!top)}
                icon={(c) => <Star size={16} color={c} />}
              />
            </>
          ) : null}
          <Chip
            label={t(`v.sort.${sort}`)}
            onPress={chooseSort}
            icon={(c) => <ArrowUpDown size={16} color={c} />}
          />
        </ScrollView>

        <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
          {q && extraTerms.length > 0 ? (
            <Text variant="caption" color="inkMuted">
              {t('discover.alsoSearched', { terms: extraTerms.join(', ') })}
            </Text>
          ) : null}
          {active.isPending && (q || !text) ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} height={250} width="47%" radius={24} />
              ))}
            </View>
          ) : active.isError && raw.length === 0 ? (
            <ErrorState
              message={errorMessage(active.error, t)}
              onRetry={() => void active.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title={q ? t('discover.noResults', { q }) : t('feed.emptyTitle')}
              body={q ? t('discover.noResultsBody') : t('v.discover.noMatch')}
            />
          ) : (
            <Rise>
              <Text variant="label" color="inkMuted" style={{ marginBottom: theme.space[3] }}>
                {t('v.discover.found', { count: items.length })}
              </Text>
              <TileGrid items={items} width={contentWidth} source={q ? 'search' : 'feed'} />
            </Rise>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
