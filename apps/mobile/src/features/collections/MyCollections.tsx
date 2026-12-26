import { type CollectionSellerView, COLLECTIONS_PER_SHOP } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, RefreshControl, View } from 'react-native';
import { SimplePage } from '../../components/SimplePage';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { Block, Tag } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import { useMyShop } from '../shop/api';
import { useDeleteCollection, useMyCollections } from './api';

/** "My photos": every photo of the shop with products marked in it, and how each one stands. */
export function MyCollections() {
  const { t } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('collections');
  const shop = useMyShop();
  const active = on && shop.data?.status === 'active';
  const query = useMyCollections(active);
  const pull = useRefreshByUser(query.refetch);
  const items = query.data ?? [];

  let body: React.ReactNode;
  if (!on) body = <Text color="inkMuted">{t('collections.mine.unavailable')}</Text>;
  else if (shop.isPending) body = <LoadingState lines={3} />;
  else if (shop.isError)
    body = <ErrorState message={errorMessage(shop.error, t)} onRetry={() => void shop.refetch()} />;
  else if (!active) body = <Text color="inkMuted">{t('collections.mine.shopNotActive')}</Text>;
  if (body) return <SimplePage title={t('collections.mine.title')}>{body}</SimplePage>;

  const full = items.length >= COLLECTIONS_PER_SHOP;
  return (
    <SimplePage
      title={t('collections.mine.title')}
      flush
      refreshControl={<RefreshControl {...pull} />}
      footer={
        <Button
          label={t('collections.mine.new')}
          icon={<Plus size={20} color={theme.colors.onMarigold} />}
          disabled={full || query.isPending}
          onPress={() => router.push('/my-collections/new' as never)}
        />
      }
    >
      <OfflineBanner />
      {query.isPending ? (
        <LoadingState lines={3} />
      ) : query.isError && items.length === 0 ? (
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          art="photo"
          title={t('collections.mine.empty')}
          body={t('collections.mine.emptyBody')}
        />
      ) : (
        items.map((c) => <Row key={c.id} collection={c} />)
      )}
      {full ? (
        <Text color="inkMuted" style={{ paddingHorizontal: theme.space[4] }}>
          {t('collections.mine.full', { count: COLLECTIONS_PER_SHOP })}
        </Text>
      ) : null}
    </SimplePage>
  );
}

function Row({ collection: c }: { collection: CollectionSellerView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const del = useDeleteCollection();
  const title = (language === 'ta' && c.titleTa) || c.titleEn;
  const hidden = c.products.filter((p) => !p.visible).length;
  const confirm = () =>
    Alert.alert(t('collections.mine.deleteTitle'), t('collections.mine.deleteBody'), [
      { text: t('collections.mine.keep'), style: 'cancel' },
      {
        text: t('collections.mine.delete'),
        style: 'destructive',
        onPress: () =>
          del.mutate(c.id, {
            onError: (err) => Alert.alert(t('collections.mine.deleteFailed'), errorMessage(err, t)),
          }),
      },
    ]);
  return (
    <Block>
      <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
        <View style={{ width: 96 }}>
          <XImage image={c.photo} aspectRatio={4 / 5} accessibilityLabel="" />
        </View>
        <View style={{ flex: 1, gap: theme.space[2], alignItems: 'flex-start' }}>
          <Tag
            label={t(`collections.mine.status.${c.status}`)}
            tone={c.status === 'live' ? 'sage' : c.status === 'pending' ? 'warm' : 'coral'}
          />
          <Text variant="label" weight={600} numberOfLines={2}>
            {title}
          </Text>
          <Text variant="caption" color="inkMuted">
            {t('v.home.makerProducts', { count: c.products.length })}
          </Text>
          {c.heldReason && c.status !== 'live' && c.status !== 'pending' ? (
            <Text variant="caption" color="critical">
              {c.heldReason}
            </Text>
          ) : null}
          {hidden ? (
            <Text variant="caption" color="inkMuted">
              {t('collections.mine.hidden', { count: hidden })}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {c.status !== 'removed' ? (
          <Button
            size="small"
            variant="secondary"
            label={t('collections.mine.edit')}
            accessibilityLabel={`${t('collections.mine.edit')}, ${title}`}
            onPress={() => router.push(`/my-collections/${c.id}` as never)}
          />
        ) : null}
        <Button
          size="small"
          variant="secondary"
          label={t('collections.mine.delete')}
          accessibilityLabel={`${t('collections.mine.delete')}, ${title}`}
          loading={del.isPending}
          onPress={confirm}
        />
      </View>
    </Block>
  );
}
