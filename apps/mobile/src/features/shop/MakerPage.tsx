import type { MyShop } from '@xatu/shared';
import { Button, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavScroll, useNavSpace } from '../../components/floatingNav';
import { EmptyState, ErrorState, OfflineBanner } from '../../components/States';
import { Block, BrandHeader, Skeleton } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useMyShop } from './api';

/** One of the maker's main pages: waits for the shop, or shows how to open one. */
export function MakerPage({
  header,
  onRefresh,
  children,
}: {
  header?: (shop: MyShop) => ReactNode;
  /** Also reload what this page shows besides the shop. */
  onRefresh?: () => Promise<unknown>;
  children: (shop: MyShop) => ReactNode;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const query = useMyShop();
  const pull = useRefreshByUser(() => Promise.all([query.refetch(), onRefresh?.()]));
  const shop = query.data;
  return (
    <SafeAreaView
      // The bottom menu keeps clear of the home bar by itself; without a shop there is no menu.
      edges={shop ? ['top'] : ['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View style={{ paddingHorizontal: theme.space[4] }}>
        {shop && header ? header(shop) : <BrandHeader />}
      </View>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: theme.space[2],
          // Without a shop there is no menu to stay clear of.
          paddingBottom: theme.space[6] + (shop ? space : 0),
        }}
        {...navScroll}
        refreshControl={<RefreshControl {...pull} />}
      >
        <OfflineBanner />
        {query.isPending ? (
          <Block>
            <Skeleton height={28} width="60%" />
            <Skeleton height={96} />
            <Skeleton height={56} />
          </Block>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        ) : !shop ? (
          <EmptyState
            art="shop"
            title={t('shop.open')}
            body={t('shop.openBody')}
            action={<Button label={t('shop.open')} onPress={() => router.replace('/shop/new')} />}
          />
        ) : (
          children(shop)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
