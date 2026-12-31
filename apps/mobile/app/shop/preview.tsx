import type { MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { BottomBar } from '../../src/components/BottomBar';
import { PhotoPage } from '../../src/components/PhotoPage';
import { SimplePage } from '../../src/components/SimplePage';
import { ErrorState, LoadingState, OfflineBanner } from '../../src/components/States';
import { Card } from '../../src/components/varor';
import { type TileProduct, TileGrid } from '../../src/features/discovery/ProductTile';
import { useCategories, useMyShop, useShopAction } from '../../src/features/shop/api';
import { isShowable } from '../../src/features/shop/setup';
import { useSetupSteps } from '../../src/features/shop/SetupList';
import {
  coverHeightFor,
  ShopAbout,
  ShopCover,
  ShopNameTag,
  storyOf,
} from '../../src/features/shop/ShopLook';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { useSession } from '../../src/store/session';

/** The maker's own look at the shop before buyers can: the last stop before sending it for review. */
export default function ShopPreviewScreen() {
  const { t } = useTranslation();
  const shop = useMyShop();
  if (shop.data) return <Preview shop={shop.data} refetch={shop.refetch} />;
  return (
    <SimplePage title={t('v.maker.preview.title')}>
      {shop.isPending ? (
        <LoadingState />
      ) : (
        <ErrorState message={errorMessage(shop.error, t)} onRetry={() => void shop.refetch()} />
      )}
    </SimplePage>
  );
}

function Preview({ shop, refetch }: { shop: MyShop; refetch: () => Promise<unknown> }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const language = useSession((s) => s.language);
  const pull = useRefreshByUser(refetch);
  const categories = useCategories();
  const submit = useShopAction(shop.id, 'submit');
  const { steps, products } = useSetupSteps(shop);
  const left = steps.filter((s) => !s.done);
  const height = coverHeightFor(width);
  const items = products.filter(isShowable).map((p): TileProduct => ({ ...p, title: p.title! }));
  const look = {
    ...shop,
    category: categories.data?.find((c) => c.id === shop.categoryId) ?? null,
  };
  return (
    <PhotoPage
      title={shop.businessName}
      pull={pull}
      photoHeight={height}
      photo={
        <ShopCover name={shop.businessName} cover={shop.cover} width={width} height={height} />
      }
      footer={
        shop.status === 'draft' ? (
          <BottomBar>
            {submit.error ? (
              <Text variant="label" color="critical" accessibilityLiveRegion="polite">
                {errorMessage(submit.error, t)}
              </Text>
            ) : left.length > 0 ? (
              <Text variant="label" color="inkMuted">
                {`${t('shop.checklist.title')}: ${left.map((s) => t(`v.maker.step.${s.key}`)).join(', ')}`}
              </Text>
            ) : null}
            <Button
              label={t('shop.submit')}
              disabled={left.length > 0}
              loading={submit.isPending}
              onPress={() =>
                submit.mutate(undefined, { onSuccess: () => router.dismissTo('/shop' as never) })
              }
            />
          </BottomBar>
        ) : undefined
      }
    >
      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[5] }}>
        <View style={{ gap: theme.space[3] }}>
          <ShopNameTag shop={look} />
          <OfflineBanner />
          <Card>
            <Text weight={600}>{t('v.maker.preview.title')}</Text>
            <Text variant="label" color="inkMuted">
              {t('v.maker.preview.body')}
            </Text>
          </Card>
        </View>
        <View style={{ gap: theme.space[3] }}>
          <Text variant="heading" accessibilityRole="header">
            {t('v.store.tab.products')}
          </Text>
          {items.length > 0 ? (
            <TileGrid
              items={items}
              width={Math.min(width, 720) - theme.space[4] * 2}
              source="preview"
            />
          ) : (
            <Text color="inkMuted">{t('v.maker.preview.noProducts')}</Text>
          )}
        </View>
        <ShopAbout shop={shop} story={storyOf(shop, language)} />
      </View>
    </PhotoPage>
  );
}
