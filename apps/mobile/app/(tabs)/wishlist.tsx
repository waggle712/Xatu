import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { Heart, ShoppingBag } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HexAvatar } from '../../src/components/HexAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { IconBubble, IconButton, PageTitle, Rise, Skeleton } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { makerExtras } from '../../src/demo/extras';
import { demoImage } from '../../src/demo/fixtures';
import { TileGrid } from '../../src/features/discovery/ProductTile';
import { useBagCount } from '../../src/features/orders/api';
import { useFollowing, useSavedProducts, useSocialEnabled } from '../../src/features/social/api';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';

/** Wishlist: hearted products in a grid, and the makers you follow. */
export default function WishlistScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 600) - theme.space[4] * 2;
  const enabled = useSocialEnabled();
  const saved = useSavedProducts();
  const following = useFollowing();
  const bag = useBagCount();
  const pull = useRefreshByUser(async () => {
    await Promise.all([saved.refetch(), following.refetch()]);
  });
  const items = saved.data?.pages.flatMap((p) => p.items) ?? [];
  const makers = following.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8],
          gap: theme.space[4],
        }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <PageTitle
          title={t('v.wishlist.title')}
          subtitle={
            items.length ? t('v.wishlist.count', { count: items.length }) : t('v.wishlist.subtitle')
          }
          trailing={
            <View style={{ marginLeft: 'auto' }}>
              <IconButton
                label={t('bag.open')}
                badge={bag}
                icon={<ShoppingBag size={22} color={theme.colors.ink} />}
                onPress={() => router.push('/bag')}
              />
            </View>
          }
        />
        <OfflineBanner />

        {makers.length > 0 ? (
          <View style={{ gap: theme.space[2] }}>
            <Text variant="heading">{t('social.followingTitle')}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: theme.space[3] }}
            >
              {makers.map((m) => {
                const x = makerExtras(m.handle);
                const img = x?.logo
                  ? demoImage(x.logo)
                  : x?.portrait
                    ? demoImage(x.portrait)
                    : null;
                return (
                  <Pressable
                    key={m.handle}
                    accessibilityRole="link"
                    accessibilityLabel={m.businessName}
                    onPress={() => router.push(`/s/${m.handle}`)}
                    style={{ width: 76, alignItems: 'center', gap: 4 }}
                  >
                    <View
                      style={{
                        width: 64,
                        height: 64,
                        borderRadius: 32,
                        overflow: 'hidden',
                        borderWidth: 2,
                        borderColor: theme.colors.brandFill,
                        backgroundColor: theme.colors.surfaceWarm,
                      }}
                    >
                      {img ? (
                        <XImage image={img} aspectRatio={1} accessibilityLabel="" />
                      ) : (
                        <HexAvatar name={m.businessName} size={60} />
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
                        {m.businessName.split(' ')[0]}
                      </Text>
                      {m.verified ? <VerifiedIcon size={12} color={theme.colors.sage} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {!enabled ? (
          <EmptyState title={t('social.savedEmpty')} body={t('social.savedEmptyBody')} />
        ) : saved.isPending ? (
          <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
            <Skeleton height={250} width="48%" radius={24} />
            <Skeleton height={250} width="48%" radius={24} />
          </View>
        ) : saved.isError && items.length === 0 ? (
          <ErrorState message={errorMessage(saved.error, t)} onRetry={() => void saved.refetch()} />
        ) : items.length === 0 ? (
          <View
            style={{ alignItems: 'center', gap: theme.space[3], paddingVertical: theme.space[8] }}
          >
            <IconBubble size={84} tone="coral">
              <Heart size={38} color={theme.colors.coral} />
            </IconBubble>
            <Text variant="title" style={{ textAlign: 'center' }}>
              {t('social.savedEmpty')}
            </Text>
            <Text color="inkMuted" style={{ textAlign: 'center', maxWidth: 300 }}>
              {t('social.savedEmptyBody')}
            </Text>
            <Button label={t('social.browse')} onPress={() => router.navigate('/discover')} />
          </View>
        ) : (
          <Rise>
            <TileGrid items={items} width={contentWidth} source="saved" />
          </Rise>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
