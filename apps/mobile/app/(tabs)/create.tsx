import { APP_NAME } from '@xatu/config/brand';
import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  ArrowRight,
  BarChart3,
  BadgeCheck,
  CalendarHeart,
  Clapperboard,
  Flame,
  Hammer,
  LayoutDashboard,
  MessageCircle,
  PackagePlus,
  ShoppingBag,
  Smartphone,
  Store,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ErrorState } from '../../src/components/States';
import {
  Card,
  IconBubble,
  Press,
  Rise,
  Skeleton,
  Skyline,
  VarorLogo,
} from '../../src/components/varor';
import { DEMO_IMAGES } from '../../src/demo/images';
import { startNewProduct } from '../../src/features/catalog/ProductLists';
import { useServerFlag } from '../../src/features/flags/api';
import { useMyShop } from '../../src/features/shop/api';
import { useFeatureFlag } from '../../src/lib/analytics';
import { errorMessage } from '../../src/lib/errors';

/** "Sell on Varor": makers jump to their tools; everyone else sees why and how to open a shop. */
export default function CreateScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const sellerOnboarding = useFeatureFlag('seller_onboarding');
  const catalog = useFeatureFlag('catalog');
  const myShop = useMyShop();
  const freshToday = useServerFlag('fresh_today');
  const customRequests = useServerFlag('custom_requests');
  const festivalPreorders = useServerFlag('festival_preorders');
  const reels = useServerFlag('reels');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4], flexGrow: 1 }}
      >
        <View style={{ alignItems: 'center', gap: theme.space[2] }}>
          <VarorLogo height={80} />
          <Text variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
            {t('v.sell.title', { app: APP_NAME })}
          </Text>
          <Text color="inkMuted" style={{ textAlign: 'center', maxWidth: 320 }}>
            {myShop.data ? t('create.sellerBody') : t('v.sell.subtitle')}
          </Text>
        </View>
        {myShop.isPending ? (
          <Skeleton height={180} radius={24} />
        ) : myShop.isError ? (
          <ErrorState
            message={errorMessage(myShop.error, t)}
            onRetry={() => void myShop.refetch()}
          />
        ) : myShop.data ? (
          <View style={{ gap: theme.space[3] }}>
            {[
              ...(catalog && myShop.data.status !== 'suspended'
                ? [
                    {
                      icon: PackagePlus,
                      title: t('catalog.addProduct'),
                      body: t('v.sell.addBody'),
                      onPress: startNewProduct,
                    },
                  ]
                : []),
              ...(freshToday && myShop.data.status === 'active'
                ? [
                    {
                      icon: Flame,
                      title: t('fresh.post.entry'),
                      body: t('fresh.post.entryBody'),
                      onPress: () => router.push('/post-batch' as never),
                    },
                  ]
                : []),
              ...(reels && myShop.data.status === 'active'
                ? [
                    {
                      icon: Clapperboard,
                      title: t('reels.post.entry'),
                      body: t('reels.post.entryBody'),
                      onPress: () => router.push('/reel-new' as never),
                    },
                  ]
                : []),
              ...(reels && myShop.data.status === 'active'
                ? [
                    {
                      icon: BarChart3,
                      title: t('reels.mine.entry'),
                      body: t('reels.mine.entryBody'),
                      onPress: () => router.push('/my-reels' as never),
                    },
                  ]
                : []),
              ...(festivalPreorders && myShop.data.status === 'active'
                ? [
                    {
                      icon: CalendarHeart,
                      title: t('festival.maker.title'),
                      body: t('festival.maker.entry'),
                      onPress: () => router.push('/shop/preorders' as never),
                    },
                  ]
                : []),
              ...(customRequests && myShop.data.status === 'active'
                ? [
                    {
                      icon: Hammer,
                      title: t('custom.maker.entry'),
                      body: t('custom.maker.subtitle'),
                      onPress: () => router.push('/shop/requests' as never),
                    },
                  ]
                : []),
              {
                icon: ShoppingBag,
                title: t('sellerOrders.title'),
                body: t('v.sell.ordersBody'),
                onPress: () => router.push('/shop/orders' as never),
              },
              {
                icon: LayoutDashboard,
                title: t('v.maker.title'),
                body: myShop.data.businessName,
                onPress: () => router.push('/shop'),
              },
            ].map((a, i) => (
              <Rise key={a.title} index={i}>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={a.title}
                  onPress={a.onPress}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.space[3],
                    padding: theme.space[4],
                    borderRadius: theme.radius.lg,
                    backgroundColor: i === 0 ? theme.colors.marigold : theme.colors.surfaceRaised,
                    borderWidth: i === 0 ? 0 : 1,
                    borderColor: theme.colors.line,
                  }}
                >
                  <IconBubble tone={i === 0 ? 'warm' : 'sage'}>
                    <a.icon size={22} color={theme.colors.brand} />
                  </IconBubble>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading" color={i === 0 ? 'onMarigold' : 'ink'}>
                      {a.title}
                    </Text>
                    <Text variant="caption" color={i === 0 ? 'onMarigold' : 'inkMuted'}>
                      {a.body}
                    </Text>
                  </View>
                  <ArrowRight
                    size={22}
                    color={i === 0 ? theme.colors.onMarigold : theme.colors.ink}
                  />
                </Press>
              </Rise>
            ))}
          </View>
        ) : (
          <>
            <Image
              source={DEMO_IMAGES['i-shop-stall']}
              style={{ width: '100%', height: 150 }}
              contentFit="contain"
              accessible={false}
            />
            <Card style={{ gap: theme.space[4] }}>
              {[
                { icon: Store, title: t('v.sell.b1'), body: t('v.sell.b1Body') },
                { icon: Smartphone, title: t('v.sell.b2'), body: t('v.sell.b2Body') },
                { icon: MessageCircle, title: t('v.sell.b3'), body: t('v.sell.b3Body') },
                { icon: BadgeCheck, title: t('v.sell.b4'), body: t('v.sell.b4Body') },
              ].map((b) => (
                <View key={b.title} style={{ flexDirection: 'row', gap: theme.space[3] }}>
                  <IconBubble size={42}>
                    <b.icon size={20} color={theme.colors.brand} />
                  </IconBubble>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{b.title}</Text>
                    <Text variant="caption" color="inkMuted">
                      {b.body}
                    </Text>
                  </View>
                </View>
              ))}
            </Card>
            {sellerOnboarding ? (
              <Button
                label={t('shop.open')}
                trailingIcon={<ArrowRight size={22} color={theme.colors.onMarigold} />}
                onPress={() => router.push('/shop/new')}
              />
            ) : (
              <Text color="inkMuted" style={{ textAlign: 'center' }}>
                {t('create.buyerBody')}
              </Text>
            )}
          </>
        )}
        <View style={{ marginTop: 'auto' }}>
          <Skyline height={80} variant="line" />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
