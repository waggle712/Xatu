import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../src/components/States';
import { BrandHeader, Divider } from '../src/components/varor';
import { useFeed, useMakers } from '../src/features/discovery/api';
import { mapAvailable, MakerMap } from '../src/features/discovery/FeedParts';
import { useBuyerLocation } from '../src/features/discovery/useBuyerLocation';
import { MakerRow } from '../src/features/discovery/visuals';
import { errorMessage } from '../src/lib/errors';
import { useRefreshByUser } from '../src/lib/useRefreshByUser';

/** Makers near you, nearest first, as a list or on a map (areas only, never exact addresses). */
export default function MakersScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useBuyerLocation();
  const feed = useFeed(location.point, null);
  const [verified, setVerified] = useState(false);
  const [featured, setFeatured] = useState(false);
  const list = useMakers(location.point, { verified, sort: featured ? 'featured' : 'nearest' });
  const pull = useRefreshByUser(list.refetch);
  const [map, setMap] = useState(false);
  const makers = list.data ?? [];
  const origin = feed.data?.pages[0]?.origin;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={t('v.home.makersNear')} />
      </View>
      <FlatList
        data={map ? [] : makers}
        keyExtractor={(m) => m.handle}
        renderItem={({ item }) => <MakerRow maker={item} />}
        ItemSeparatorComponent={Divider}
        contentContainerStyle={{
          paddingHorizontal: theme.space[4],
          paddingBottom: theme.space[8],
        }}
        refreshControl={<RefreshControl {...pull} />}
        ListHeaderComponent={
          <View style={{ gap: theme.space[3], paddingBottom: theme.space[3] }}>
            <OfflineBanner />
            {origin?.approximate ? (
              <View style={{ gap: theme.space[2] }}>
                <Text color="inkMuted">{t('feed.showingTrichy')}</Text>
                <Button
                  variant="secondary"
                  size="small"
                  label={t('feed.useLocation')}
                  onPress={() => void location.request()}
                />
              </View>
            ) : null}
            {location.status === 'denied' ? (
              <Text variant="caption" color="inkMuted">
                {t('feed.locationDenied')}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
              <Chip
                label={t('v.sort.nearest')}
                selected={!featured}
                onPress={() => setFeatured(false)}
              />
              <Chip
                label={t('v.sort.best')}
                selected={featured}
                onPress={() => setFeatured(true)}
              />
              <Chip
                label={t('v.filter.verified')}
                selected={verified}
                onPress={() => setVerified(!verified)}
              />
            </View>
            {mapAvailable && makers.length > 0 ? (
              <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
                <Chip label={t('feed.showList')} selected={!map} onPress={() => setMap(false)} />
                <Chip label={t('feed.showMap')} selected={map} onPress={() => setMap(true)} />
              </View>
            ) : null}
            {map && origin ? <MakerMap makers={makers} origin={origin} /> : null}
          </View>
        }
        ListEmptyComponent={
          map ? undefined : list.isPending ? (
            <LoadingState lines={6} />
          ) : list.isError ? (
            <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
          ) : verified ? (
            <EmptyState
              art="shop"
              title={t('v.explore.noneFiltered')}
              body={t('v.explore.noneFilteredBody')}
            />
          ) : (
            <EmptyState art="shop" title={t('feed.emptyTitle')} body={t('feed.emptyBody')} />
          )
        }
      />
    </SafeAreaView>
  );
}
