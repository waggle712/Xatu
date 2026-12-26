import { normaliseQuery } from '@xatu/shared';
import { Chip, fontFor, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ArrowUpLeft, History, TrendingUp, X } from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OfflineBanner } from '../../components/States';
import { BackIcon, Divider, IconButton } from '../../components/varor';
import { track } from '../../lib/analytics';
import { useSession } from '../../store/session';
import { ReelRail } from '../reels/ReelRail';
import { useReelsOf } from '../reels/api';
import { useCategories } from '../shop/api';
import { useMakers, usePopularSearches, useSearch } from './api';
import { itemTitle } from './FeedParts';
import { ProductBrowser } from './ProductBrowser';
import { addRecent, clearRecent, readRecent } from './recentSearches';
import { useBuyerLocation } from './useBuyerLocation';
import { categoryLook, MakerRow } from './visuals';

/**
 * Search, in Tamil or English. While typing it suggests real categories, makers and products;
 * the search key (or a suggestion) opens the results with sort and filters.
 */
export function SearchScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const location = useBuyerLocation();
  const categories = useCategories();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [text, setText] = useState('');
  const [typed, setTyped] = useState('');
  /** The search whose results are open; null while choosing what to look for. */
  const [q, setQ] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    void readRecent().then(setRecent);
  }, []);
  // Ask for suggestions once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setTyped(normaliseQuery(text)), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const found = useSearch(typed.length >= 2 ? typed : '', location.point);
  const named = useMakers(location.point, { q: typed }, typed.length >= 2);
  const popular = usePopularSearches();
  const products = found.data?.pages[0]?.items ?? [];
  const has = (name: string) => normaliseQuery(name).includes(typed);
  const inCategories =
    typed.length < 2
      ? []
      : (categories.data ?? []).filter((c) => has(c.nameEn) || has(c.nameTa)).slice(0, 2);
  const makers = typed.length < 2 ? [] : (named.data ?? []).slice(0, 3);
  // Names of products that match, once each.
  const titles = useMemo(
    () => [...new Set(products.map((p) => itemTitle(p, language)))].slice(0, 6),
    [products, language],
  );

  const run = (words: string) => {
    const next = normaliseQuery(words);
    if (!next) return;
    setText(words);
    setQ(next);
    input.current?.blur();
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingRight: theme.space[4],
          paddingLeft: theme.space[1],
          paddingVertical: theme.space[1],
        }}
      >
        <BackIcon />
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 50,
            paddingLeft: theme.space[4],
            borderRadius: theme.radius.md,
            borderWidth: 1.5,
            borderColor: theme.colors.brand,
            backgroundColor: theme.colors.surfaceRaised,
          }}
        >
          <TextInput
            ref={input}
            autoFocus
            value={text}
            onChangeText={(v) => {
              setText(v);
              setQ(null);
            }}
            onSubmitEditing={() => run(text)}
            placeholder={t('v.search.placeholder')}
            placeholderTextColor={theme.colors.inkMuted}
            accessibilityLabel={t('v.search.placeholder')}
            returnKeyType="search"
            autoCorrect={false}
            maxLength={60}
            style={{
              flex: 1,
              minHeight: 47,
              fontSize: 16,
              color: theme.colors.ink,
              fontFamily: fontFor(500, text || t('v.search.placeholder')),
            }}
          />
          {text ? (
            <IconButton
              label={t('discover.clear')}
              icon={<X size={20} strokeWidth={2} color={theme.colors.inkMuted} />}
              onPress={() => {
                setText('');
                setQ(null);
                input.current?.focus();
              }}
            />
          ) : null}
        </View>
      </View>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <OfflineBanner />
      </View>

      {q ? (
        <Results key={q} q={q} onFound={() => void addRecent(q).then(setRecent)} />
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ padding: theme.space[4], gap: theme.space[5] }}
        >
          {typed.length < 2 ? (
            <>
              {recent.length > 0 ? (
                <View>
                  <View
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text variant="heading" accessibilityRole="header">
                      {t('discover.recent')}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('discover.clearRecent')}, ${t('discover.recent')}`}
                      onPress={() => void clearRecent().then(() => setRecent([]))}
                      style={{ minHeight: 48, justifyContent: 'center' }}
                    >
                      <Text
                        variant="label"
                        color="brand"
                        style={{ textDecorationLine: 'underline' }}
                      >
                        {t('discover.clearRecent')}
                      </Text>
                    </Pressable>
                  </View>
                  {recent.map((term) => (
                    <Line
                      key={term}
                      label={term}
                      icon={<History size={20} color={theme.colors.inkMuted} />}
                      onPress={() => run(term)}
                    />
                  ))}
                </View>
              ) : null}
              {popular.data?.length ? (
                <View style={{ gap: theme.space[3] }}>
                  <Text variant="heading" accessibilityRole="header">
                    {t('v.search.popular')}
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                    {popular.data.map((term) => (
                      <Chip
                        key={term}
                        label={term}
                        icon={(color) => <TrendingUp size={16} strokeWidth={2} color={color} />}
                        onPress={() => run(term)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}
              <View style={{ gap: theme.space[3] }}>
                <Text variant="heading" accessibilityRole="header">
                  {t('v.explore.categories')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                  {(categories.data ?? []).map((c) => {
                    const [Icon] = categoryLook(c.slug);
                    return (
                      <Chip
                        key={c.slug}
                        accessibilityRole="link"
                        label={language === 'ta' ? c.nameTa : c.nameEn}
                        icon={(color) => <Icon size={17} strokeWidth={1.8} color={color} />}
                        onPress={() => router.push(`/category/${c.slug}` as never)}
                      />
                    );
                  })}
                </View>
              </View>
              <Text color="inkMuted">{t('discover.hint')}</Text>
            </>
          ) : (
            <View>
              <Line
                label={t('v.search.for', { q: text.trim() })}
                strong
                onPress={() => run(text)}
              />
              {inCategories.map((c) => {
                const [Icon] = categoryLook(c.slug);
                return (
                  <Line
                    key={c.slug}
                    label={language === 'ta' ? c.nameTa : c.nameEn}
                    detail={t('v.search.inCategory')}
                    icon={<Icon size={20} strokeWidth={1.8} color={theme.colors.brand} />}
                    onPress={() => router.push(`/category/${c.slug}` as never)}
                  />
                );
              })}
              {makers.map((m) => (
                <View key={m.handle}>
                  <Divider />
                  <MakerRow maker={m} />
                </View>
              ))}
              {titles.map((title) => (
                <Line key={title} label={title} onPress={() => run(title)} />
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Results({ q, onFound }: { q: string; onFound: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useBuyerLocation();
  // The same request as the list below makes, so it is sent once.
  const search = useSearch(q, location.point, null, {}, true);
  const named = useMakers(location.point, { q });
  const reels = useReelsOf({ q });
  const first = search.data?.pages[0];
  const others = (first?.terms ?? []).filter((term) => term !== q);
  const makers = (named.data ?? []).slice(0, 5);

  // One event per finished search (never the words, only their length).
  const reported = useRef(false);
  useEffect(() => {
    if (!first || reported.current) return;
    reported.current = true;
    track('search_performed', {
      query_length: q.length,
      results: first.items.length,
      transliterated: first.terms.length > 1,
    });
    if (first.items.length > 0) onFound();
  }, [first, onFound, q]);

  return (
    <ProductBrowser
      q={q}
      header={
        makers.length > 0 || others.length > 0 || reels.data?.length ? (
          <View style={{ gap: theme.space[4] }}>
            {makers.length > 0 ? (
              <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[4] }}>
                <Text variant="title" accessibilityRole="header">
                  {t('v.search.makers')}
                </Text>
                {makers.map((m) => (
                  <MakerRow key={m.handle} maker={m} />
                ))}
              </View>
            ) : null}
            <ReelRail title={t('v.search.reels')} reels={reels.data ?? []} />
            {others.length > 0 ? (
              <Text
                variant="caption"
                color="inkMuted"
                style={{ paddingHorizontal: theme.space[4] }}
              >
                {t('discover.alsoSearched', { terms: others.join(', ') })}
              </Text>
            ) : null}
          </View>
        ) : null
      }
      title={
        makers.length > 0 || reels.data?.length ? (
          <Text
            variant="title"
            accessibilityRole="header"
            style={{ paddingHorizontal: theme.space[4] }}
          >
            {t('v.search.products')}
          </Text>
        ) : null
      }
    />
  );
}

/** One suggestion. */
function Line({
  label,
  detail,
  icon,
  strong,
  onPress,
}: {
  label: string;
  detail?: string;
  icon?: ReactNode;
  strong?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, detail].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {icon}
      <Text weight={strong ? 700 : 500} numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </Text>
      {detail ? (
        <Text variant="caption" color="inkMuted">
          {detail}
        </Text>
      ) : (
        <ArrowUpLeft size={18} color={theme.colors.inkMuted} />
      )}
    </Pressable>
  );
}
