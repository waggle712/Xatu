import { Button, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { useNavScroll, useNavSpace } from '../../src/components/floatingNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import { Tabs } from '../../src/components/Tabs';
import { PageTitle } from '../../src/components/varor';
import { SignInInvite } from '../../src/features/auth/SignInInvite';
import { TileGrid, TileSkeletons } from '../../src/features/discovery/ProductTile';
import { BagButton } from '../../src/features/orders/parts';
import { useFollowing, useSavedProducts, useSocialEnabled } from '../../src/features/social/api';
import { FollowedMakers } from '../../src/features/social/FollowedMakers';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';

/** Wishlist: the products with a heart, and the makers the buyer follows. */
export default function WishlistScreen() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return signedIn ? <Wishlist /> : <GuestWishlist />;
}

function GuestWishlist() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingLeft: theme.space[4] }}>
        <PageTitle title={t('v.wishlist.title')} />
      </View>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: theme.space[4] }}>
        <SignInInvite
          art="heart"
          title={t('v.guest.wishlistTitle')}
          body={t('v.guest.wishlistBody')}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function Wishlist() {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const enabled = useSocialEnabled();
  const saved = useSavedProducts();
  const following = useFollowing();
  const [tab, setTab] = useState<'products' | 'makers'>('products');
  const pull = useRefreshByUser(async () => {
    await Promise.all([saved.refetch(), following.refetch()]);
  });
  const items = saved.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingLeft: theme.space[4], paddingRight: theme.space[1] }}>
        <PageTitle title={t('v.wishlist.title')} trailing={<BagButton />} />
      </View>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'products', label: t('v.store.tab.products') },
          { key: 'makers', label: t('v.wishlist.makers') },
        ]}
      />
      <ScrollView
        key={tab}
        contentContainerStyle={{
          padding: theme.space[4],
          paddingBottom: theme.space[8] + space,
          gap: theme.space[4],
          flexGrow: 1,
        }}
        {...navScroll}
        refreshControl={<RefreshControl {...pull} />}
      >
        <OfflineBanner />
        {tab === 'makers' ? (
          <FollowedMakers />
        ) : enabled && saved.isPending ? (
          <TileSkeletons width={contentWidth} />
        ) : saved.isError && items.length === 0 ? (
          <ErrorState message={errorMessage(saved.error, t)} onRetry={() => void saved.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            art="heart"
            title={t('social.savedEmpty')}
            body={t('social.savedEmptyBody')}
            action={
              <Button label={t('v.product.browse')} onPress={() => router.navigate('/discover')} />
            }
          />
        ) : (
          <>
            <TileGrid items={items} width={contentWidth} source="saved" />
            {saved.hasNextPage ? (
              <Button
                variant="secondary"
                label={t('social.showMore')}
                loading={saved.isFetchingNextPage}
                onPress={() => void saved.fetchNextPage()}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
