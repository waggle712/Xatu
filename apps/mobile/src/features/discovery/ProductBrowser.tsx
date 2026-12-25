import { Button, useTheme } from '@xatu/ui';
import { type ReactElement, type ReactNode, useMemo, useState } from 'react';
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
import { gridSize, ProductTile, TileSkeletons } from './ProductTile';
import { RefineBar } from './RefineBar';
import { useBuyerLocation } from './useBuyerLocation';

/**
 * Products with sort, filters and endless scrolling: everything nearby, one category, or the
 * results of a search. `header` scrolls away with the list.
 */
export function ProductBrowser({
  category = null,
  q = '',
  initial = {},
  header,
  title,
}: {
  category?: string | null;
  q?: string;
  initial?: Refine;
  header?: ReactElement | null;
  /** Between the header and the sort and filter row. */
  title?: ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const { columns, tile, gap } = gridSize(contentWidth);
  const location = useBuyerLocation();
  const [refine, setRefine] = useState<Refine>(initial);
  const feed = useFeed(location.point, category, refine);
  const search = useSearch(q, location.point, category, refine);
  const list = q ? search : feed;
  const pull = useRefreshByUser(list.refetch);
  const items = useMemo(() => {
    // A product that moved between two pages while scrolling must not show twice.
    const seen = new Set<string>();
    return (list.data?.pages ?? [])
      .flatMap((p) => p.items)
      .filter((i) => !seen.has(i.id) && seen.add(i.id));
  }, [list.data]);
  const narrowed = Object.entries(refine).some(([k, v]) => k !== 'sort' && v !== undefined);

  return (
    <FlatList
      key={columns}
      data={items}
      numColumns={columns}
      keyExtractor={(i) => i.id}
      renderItem={({ item, index }) => (
        <ProductTile item={item} width={tile} position={index} source={q ? 'search' : 'feed'} />
      )}
      style={{ alignSelf: 'center', width: '100%', maxWidth: 720 }}
      contentContainerStyle={{ gap: theme.space[5], paddingBottom: theme.space[8] }}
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
          {title}
          <RefineBar value={refine} onChange={setRefine} />
        </View>
      }
      ListEmptyComponent={
        <View style={{ paddingHorizontal: theme.space[4] }}>
          {list.isPending ? (
            <TileSkeletons width={contentWidth} />
          ) : list.isError ? (
            <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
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
      }
      ListFooterComponent={
        list.isFetchingNextPage ? (
          <ActivityIndicator color={theme.colors.brand} style={{ padding: theme.space[4] }} />
        ) : undefined
      }
    />
  );
}
