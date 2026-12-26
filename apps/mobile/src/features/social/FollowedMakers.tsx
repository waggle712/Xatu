import type { FollowedShop } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { MakerAvatar } from '../../components/MakerAvatar';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { Divider, Press } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useFollowing, useSocialEnabled } from './api';
import { FollowButton } from './SocialButtons';

/** The makers the buyer follows, newest first. */
export function FollowedMakers() {
  const { t } = useTranslation();
  const enabled = useSocialEnabled();
  const query = useFollowing();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  if (enabled && query.isPending) return <LoadingState lines={5} />;
  if (query.isError && items.length === 0) {
    return (
      <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        art="shop"
        title={t('social.followingEmpty')}
        body={t('social.followingEmptyBody')}
        action={
          <Button label={t('social.browse')} onPress={() => router.push('/makers' as never)} />
        }
      />
    );
  }
  return (
    <View>
      {items.map((shop, i) => (
        <View key={shop.handle}>
          {i > 0 ? <Divider /> : null}
          <Row shop={shop} />
        </View>
      ))}
      {query.hasNextPage ? (
        <Button
          variant="secondary"
          label={t('social.showMore')}
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
    </View>
  );
}

function Row({ shop }: { shop: FollowedShop }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const place = [shop.areaName, shop.city].filter(Boolean).join(', ');
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: theme.space[3],
        paddingVertical: theme.space[3],
      }}
    >
      <Press
        accessibilityRole="link"
        accessibilityLabel={[
          shop.businessName,
          place,
          shop.acceptingOrders ? null : t('social.shopPaused'),
        ]
          .filter(Boolean)
          .join(', ')}
        onPress={() => router.push(`/s/${shop.handle}`)}
        haptic={false}
        style={{
          flexGrow: 1,
          flexBasis: 180,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          minHeight: 48,
        }}
      >
        <MakerAvatar square name={shop.businessName} image={shop.cover} size={56} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
            <Text variant="heading" numberOfLines={2} style={{ flexShrink: 1 }}>
              {shop.businessName}
            </Text>
            {shop.verified ? <VerifiedIcon size={16} color={theme.colors.midnight} /> : null}
          </View>
          <Text variant="caption" color="inkMuted" numberOfLines={2}>
            {place}
          </Text>
          {shop.acceptingOrders ? null : (
            <Text variant="caption" weight={600} color="critical">
              {t('social.shopPaused')}
            </Text>
          )}
        </View>
      </Press>
      <FollowButton size="small" handle={shop.handle} businessName={shop.businessName} />
    </View>
  );
}
