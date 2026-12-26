import type { ReelSellerView, ReelsConfig } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, FlatList, RefreshControl, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SimplePage } from '../../components/SimplePage';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { Block, BrandHeader, Tag } from '../../components/varor';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useProductTitle } from '../catalog/useProductTitle';
import { useServerFlag } from '../flags/api';
import { useMyShop } from '../shop/api';
import { useDeleteReel, useMyReels, useReelsConfig, useUpdateReel } from './api';
import { CaptionField, ProductPicker } from './ReelFields';

const KNOWN_REASONS = ['auto_hidden_reports', 'held_after_report'];

/** "My reels": every reel of the seller's shop with its status and numbers; edit and delete. */
export function MyReels() {
  const { t } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('reels');
  const shop = useMyShop();
  const config = useReelsConfig(on);
  const active = on && shop.data?.status === 'active';
  const query = useMyReels(active);
  const pull = useRefreshByUser(query.refetch);
  const del = useDeleteReel();
  const [editing, setEditing] = useState<ReelSellerView | null>(null);

  const closed =
    !on ||
    (config.isError &&
      config.error instanceof ApiRequestError &&
      config.error.code === 'feature_off');

  const confirmDelete = useCallback(
    (r: ReelSellerView) =>
      Alert.alert(t('reels.mine.deleteTitle'), t('reels.mine.deleteBody'), [
        { text: t('reels.mine.keep'), style: 'cancel' },
        {
          text: t('reels.mine.delete'),
          style: 'destructive',
          onPress: () =>
            del.mutate(r.id, {
              onError: (err) => {
                // Already gone (404): the row is dropped by the hook, nothing to tell the seller.
                if (err instanceof ApiRequestError && err.code === 'reel_not_found') return;
                Alert.alert(t('reels.mine.deleteFailed'), errorMessage(err, t));
              },
            }),
        },
      ]),
    [del, t],
  );

  const shell = (body: React.ReactNode) => (
    <SimplePage title={t('reels.mine.title')}>{body}</SimplePage>
  );

  if (closed) return shell(<Text color="inkMuted">{t('reels.post.unavailable')}</Text>);
  if (shop.isPending || config.isPending) return shell(<LoadingState lines={3} />);
  if (shop.isError)
    return shell(
      <ErrorState message={errorMessage(shop.error, t)} onRetry={() => void shop.refetch()} />,
    );
  if (shop.data?.status !== 'active')
    return shell(<Text color="inkMuted">{t('reels.post.shopNotActive')}</Text>);
  if (config.isError || !config.data)
    return shell(
      <ErrorState message={errorMessage(config.error, t)} onRetry={() => void config.refetch()} />,
    );

  if (editing) {
    return <EditForm reel={editing} config={config.data} onClose={() => setEditing(null)} />;
  }

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const retryMore = () => {
    // An expired page link starts the list again from page 1; any other failure retries that page.
    if (query.error instanceof ApiRequestError && query.error.code === 'invalid_cursor')
      void query.restart();
    else if (query.hasNextPage) void query.fetchNextPage();
    else void query.refetch();
  };
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={t('reels.mine.title')} />
      </View>
      <FlatList
        data={items}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ gap: theme.space[2], paddingBottom: theme.space[6], flexGrow: 1 }}
        refreshControl={<RefreshControl {...pull} />}
        ListHeaderComponent={<OfflineBanner />}
        renderItem={({ item }) => (
          <ReelRow
            reel={item}
            onEdit={() => setEditing(item)}
            onDelete={() => confirmDelete(item)}
          />
        )}
        ListEmptyComponent={
          query.isPending ? (
            <LoadingState lines={3} />
          ) : query.isError ? (
            <ErrorState
              message={errorMessage(query.error, t)}
              onRetry={() => void query.refetch()}
            />
          ) : (
            <EmptyState
              art="photo"
              title={t('reels.mine.empty')}
              body={t('reels.mine.emptyBody')}
            />
          )
        }
        ListFooterComponent={
          items.length > 0 && query.isError ? (
            <View
              style={{ gap: theme.space[2], padding: theme.space[4] }}
              accessibilityLiveRegion="polite"
            >
              <Text color="critical">{errorMessage(query.error, t)}</Text>
              <Button
                variant="secondary"
                label={t('states.retry')}
                accessibilityLabel={t('reels.mine.moreFailedRetry')}
                onPress={retryMore}
              />
            </View>
          ) : query.hasNextPage ? (
            <View style={{ padding: theme.space[4] }}>
              <Button
                variant="secondary"
                label={t('reels.mine.loadMore')}
                accessibilityLabel={t('reels.mine.loadMore')}
                loading={query.isFetchingNextPage}
                onPress={() => void query.fetchNextPage()}
              />
            </View>
          ) : undefined
        }
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          // Not while in error: that would fire the same bad request again and again.
          if (query.hasNextPage && !query.isFetchingNextPage && !query.isError)
            void query.fetchNextPage();
        }}
      />
    </SafeAreaView>
  );
}

function reasonText(reason: string, t: (k: string) => string): string {
  return KNOWN_REASONS.includes(reason) ? t(`reels.mine.reason.${reason}`) : reason;
}

function ReelRow({
  reel,
  onEdit,
  onDelete,
}: {
  reel: ReelSellerView;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const s = reel.stats;
  const stats: [string, number][] = [
    ['views', s.views],
    ['likes', s.likes],
    ['productTaps', s.productTaps],
    ['follows', s.follows],
    ['chats', s.chats],
  ];
  const tone =
    reel.status === 'live'
      ? 'sage'
      : reel.status === 'processing' || reel.status === 'in_review'
        ? 'warm'
        : 'coral';
  return (
    <Block>
      <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
        <Image
          source={{ uri: reel.coverUrl }}
          style={{ width: 72, height: 128, borderRadius: theme.radius.sm }}
          contentFit="cover"
          accessible={false}
        />
        <View style={{ flex: 1, gap: theme.space[2], alignItems: 'flex-start' }}>
          <Tag label={t(`reels.mine.status.${reel.status}`)} tone={tone} />
          <Text numberOfLines={3}>{reel.caption || t('reels.mine.noCaption')}</Text>
        </View>
      </View>
      {reel.heldReason && (reel.status === 'held' || reel.status === 'removed') ? (
        <Text color="critical">{reasonText(reel.heldReason, t)}</Text>
      ) : null}
      <View
        accessible
        accessibilityLabel={stats
          .map(([k, n]) => t(`reels.mine.stat.${k}`, { count: n }))
          .join(', ')}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}
      >
        {stats.map(([k, n]) => (
          <View key={k} style={{ minWidth: 64 }}>
            <Text variant="heading">{String(n)}</Text>
            <Text variant="caption" color="inkMuted">
              {t(`reels.mine.statLabel.${k}`)}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {reel.status !== 'removed' ? (
          <Button
            size="small"
            variant="secondary"
            label={t('reels.mine.edit')}
            accessibilityLabel={t('reels.mine.edit')}
            onPress={onEdit}
          />
        ) : null}
        <Button
          size="small"
          variant="secondary"
          label={t('reels.mine.delete')}
          accessibilityLabel={t('reels.mine.delete')}
          onPress={onDelete}
        />
      </View>
    </Block>
  );
}

function EditForm({
  reel,
  config,
  onClose,
}: {
  reel: ReelSellerView;
  config: ReelsConfig;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const save = useUpdateReel();
  const nameOf = useProductTitle();
  const [caption, setCaption] = useState(reel.caption);
  const [chosen, setChosen] = useState(reel.products.map((p) => p.id));
  const keep = reel.products.map((p) => ({
    id: p.id,
    title: nameOf(p),
    imageUrl: p.imageUrl,
  }));
  return (
    <SimplePage title={t('reels.mine.editTitle')}>
      {reel.status === 'held' ? <Text color="inkMuted">{t('reels.mine.editHeldNote')}</Text> : null}
      <CaptionField value={caption} onChange={setCaption} config={config} />
      <ProductPicker chosen={chosen} onChange={setChosen} config={config} keep={keep} />
      {save.isError ? (
        <Text color="critical" accessibilityRole="alert">
          {errorMessage(save.error, t)}
        </Text>
      ) : null}
      <View style={{ gap: theme.space[2] }}>
        <Button
          label={t('reels.mine.save')}
          accessibilityLabel={t('reels.mine.save')}
          loading={save.isPending}
          disabled={caption.trim().length > config.captionMax}
          // Always sends productIds: it replaces the whole set, so stale tags drop on save.
          onPress={() =>
            save.mutate(
              { id: reel.id, caption: caption.trim(), productIds: chosen },
              { onSuccess: onClose },
            )
          }
        />
        <Button
          variant="secondary"
          label={t('reels.mine.cancel')}
          accessibilityLabel={t('reels.mine.cancel')}
          onPress={onClose}
        />
      </View>
    </SimplePage>
  );
}
