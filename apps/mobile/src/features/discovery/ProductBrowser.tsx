import type { FeedItem } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { type ReactElement, type ReactNode, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  useWindowDimensions,
  View,
} from 'react-native';
import { EmptyState, ErrorState } from '../../components/States';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { type Refine, useFeed, useSearch } from './api';
import { useNavScroll, useNavSpace } from '../../components/floatingNav';
import { FIRST_PRODUCTS, gridSize, ProductTile, TileGrid, TileSkeletons } from './ProductTile';
import { FilterButton, RefineBar } from './RefineBar';
import { useBuyerLocation } from './useBuyerLocation';

/**
 * Products with sort, filters and endless scrolling: everything nearby, one category, or the
 * results of a search. `header` scrolls away with the list; `top` stays, and gets a button that
 * opens the filters from anywhere in the list.
 */
export function ProductBrowser({
  category = null,
  q = '',
  initial = {},
  header,
  title,
  after,
  top,
}: {
  category?: string | null;
  q?: string;
  initial?: Refine;
  header?: ReactElement | null;
  /** Between the header and the sort and filter row; `narrowed`: filters are on. */
  title?: ReactNode | ((narrowed: boolean) => ReactNode);
  /** Shown once the first products have had their place; first when nothing was found. */
  after?: ReactElement | null;
  top?: (filterButton: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const { columns, tile, gap } = gridSize(contentWidth);
  const location = useBuyerLocation();
  const [refine, setRefineState] = useState<Refine>(initial);
  const [open, setOpen] = useState<'sort' | 'filter' | null>(null);
  const listRef = useRef<FlatList<FeedItem>>(null);
  const scrolled = useRef(0);
  const barAt = useRef(0);
  /** The filters were opened from the top of the page: show what they found, not the header. */
  const jump = useRef(false);
  // New results start at the top, not somewhere down the old list.
  const setRefine = (next: Refine) => {
    setRefineState(next);
    if (jump.current || scrolled.current > barAt.current) {
      listRef.current?.scrollToOffset({ offset: barAt.current, animated: false });
    }
  };
  const within = category ?? refine.category ?? null;
  const feed = useFeed(location.point, within, refine, !q);
  const search = useSearch(q, location.point, within, refine, true);
  const list = q ? search : feed;
  const pull = useRefreshByUser(list.refetch);
  const items = useMemo(() => {
    // A product that moved between two pages while scrolling must not show twice.
    const seen = new Set<string>();
    return (list.data?.pages ?? [])
      .flatMap((p) => p.items)
      .filter((i) => !seen.has(i.id) && seen.add(i.id));
  }, [list.data]);
  const { sort: _sort, minPaise, maxPaise, ...others } = refine;
  // A price from and to is one filter.
  const used =
    Object.values(others).filter((v) => v !== undefined).length +
    (minPaise !== undefined || maxPaise !== undefined ? 1 : 0);
  const narrowed = used > 0;
  // With something to put between them, the first products stand above the list itself.
  const first = after ? items.slice(0, FIRST_PRODUCTS) : [];
  const rest = after ? items.slice(FIRST_PRODUCTS) : items;
  const nothingFound = items.length === 0 && !list.isPending && !narrowed;

  const products = (
    <FlatList
      ref={listRef}
      {...navScroll}
      onScroll={(e) => {
        scrolled.current = e.nativeEvent.contentOffset.y;
        navScroll.onScroll(e);
      }}
      key={columns}
      data={rest}
      numColumns={columns}
      keyExtractor={(i) => i.id}
      renderItem={({ item, index }) => (
        <ProductTile
          item={item}
          width={tile}
          position={first.length + index}
          source={q ? 'search' : 'feed'}
        />
      )}
      style={{ alignSelf: 'center', width: '100%', maxWidth: 720 }}
      contentContainerStyle={{ gap: theme.space[5], paddingBottom: theme.space[8] + space }}
      columnWrapperStyle={{ gap, paddingHorizontal: theme.space[4] }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl {...pull} />}
      onEndReachedThreshold={0.6}
      onEndReached={() => {
        if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
      }}
      ListHeaderComponent={
        <View style={{ gap: theme.space[4], paddingTop: header ? 0 : theme.space[3] }}>
          {header}
          {nothingFound ? after : null}
          {typeof title === 'function' ? title(narrowed) : title}
          <View
            onLayout={(e) => {
              barAt.current = e.nativeEvent.layout.y;
            }}
          >
            <RefineBar
              value={refine}
              onChange={setRefine}
              open={open}
              setOpen={(next) => {
                jump.current = false;
                setOpen(next);
              }}
              fixedCategory={category !== null}
            />
          </View>
          {first.length > 0 ? (
            <View style={{ paddingHorizontal: theme.space[4] }}>
              <TileGrid items={first} width={contentWidth} source={q ? 'search' : 'feed'} />
            </View>
          ) : null}
          {first.length > 0 ? after : null}
          {first.length > 0 && rest.length > 0 ? (
            <Text
              variant="title"
              accessibilityRole="header"
              style={{ paddingHorizontal: theme.space[4] }}
            >
              {t('v.search.moreProducts')}
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        first.length > 0 ? undefined : (
          <View style={{ paddingHorizontal: theme.space[4] }}>
            {list.isPending ? (
              <TileSkeletons width={contentWidth} />
            ) : list.isError ? (
              <ErrorState
                message={errorMessage(list.error, t)}
                onRetry={() => void list.refetch()}
              />
            ) : narrowed ? (
              <EmptyState
                art="search"
                title={t('v.explore.noneFiltered')}
                body={t('v.explore.noneFilteredBody')}
                action={
                  <Button
                    variant="secondary"
                    label={t('v.filter.clear')}
                    onPress={() => setRefine({ sort: refine.sort })}
                  />
                }
              />
            ) : (
              <EmptyState
                art="search"
                title={q ? t('discover.noResults', { q }) : t('feed.emptyTitle')}
                body={q ? t('discover.noResultsBody') : t('feed.emptyBody')}
              />
            )}
          </View>
        )
      }
      ListFooterComponent={
        list.isFetchingNextPage ? (
          <ActivityIndicator color={theme.colors.brand} style={{ padding: theme.space[4] }} />
        ) : undefined
      }
    />
  );
  return (
    <View style={{ flex: 1 }}>
      {top?.(
        <FilterButton
          count={used}
          onPress={() => {
            jump.current = true;
            setOpen('filter');
          }}
        />,
      )}
      {products}
    </View>
  );
}
