import { APP_NAME } from '@xatu/config/brand';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { BadgeCheck, CalendarClock, type LucideIcon, MapPin, Wallet } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useNavScroll, useNavSpace } from '../../src/components/floatingNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../../src/components/BottomBar';
import { ErrorState } from '../../src/components/States';
import { Block, BrandHeader, Skeleton } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { openSignedIn } from '../../src/features/auth/afterSignIn';
import { useFeed } from '../../src/features/discovery/api';
import { useMyShop } from '../../src/features/shop/api';
import { SellMore } from '../../src/features/shop/tools';
import { useCheckoutEnabled } from '../../src/features/orders/api';
import { useFeatureFlag } from '../../src/lib/analytics';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';

/** "Sell on Varor": makers jump to their tools; everyone else sees why and how to open a shop. */
export default function SellScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const canOpen = useFeatureFlag('seller_onboarding');
  const signedIn = useSession((s) => s.status === 'signedIn');
  const query = useMyShop();
  const shop = query.data;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader title={t('v.sell.title', { app: APP_NAME })} />
      </View>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: theme.space[2],
          paddingBottom: theme.space[6] + space,
        }}
        {...navScroll}
      >
        {!signedIn ? (
          <Why />
        ) : query.isPending ? (
          <Block>
            <Skeleton height={180} />
            <Skeleton height={28} width="60%" />
          </Block>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        ) : shop ? (
          <>
            <Block>
              <Text variant="title">{shop.businessName}</Text>
              <Button label={t('v.sell.openShop')} onPress={() => router.push('/shop')} />
            </Block>
            <SellMore shop={shop} />
          </>
        ) : (
          <Why />
        )}
      </ScrollView>
      {(query.isSuccess || !signedIn) && !shop && canOpen ? (
        <BottomBar>
          <Button label={t('shop.open')} onPress={() => openSignedIn('/shop/new', 'shop')} />
        </BottomBar>
      ) : null}
    </SafeAreaView>
  );
}

function Why() {
  const { t } = useTranslation();
  const theme = useTheme();
  const canOpen = useFeatureFlag('seller_onboarding');
  const ordering = useCheckoutEnabled();
  const feed = useFeed(null, null);
  const photos = (feed.data?.pages[0]?.items ?? []).filter((p) => p.photo).slice(0, 3);
  const points: { icon: LucideIcon; title: string; body: string }[] = [
    { icon: BadgeCheck, title: t('v.sell.b1'), body: t('v.sell.b1Body') },
    { icon: MapPin, title: t('v.sell.b2'), body: t('v.sell.b2Body') },
    ordering
      ? { icon: Wallet, title: t('v.sell.b3'), body: t('v.sell.b3Body') }
      : { icon: Wallet, title: t('v.sell.b3Soon'), body: t('v.sell.b3SoonBody') },
    { icon: CalendarClock, title: t('v.sell.b4'), body: t('v.sell.b4Body') },
  ];
  return (
    <>
      <Block>
        <Text variant="display" accessibilityRole="header">
          {t('v.sell.subtitle')}
        </Text>
        {photos.length === 3 ? (
          // What makers here already sell, not a drawing of a shop.
          <View style={{ flexDirection: 'row', gap: theme.space[2] }} accessible={false}>
            {photos.map((p) => (
              <View key={p.id} style={{ flex: 1 }}>
                <XImage
                  image={p.photo}
                  aspectRatio={4 / 5}
                  borderRadius={theme.radius.sm}
                  accessibilityLabel=""
                />
              </View>
            ))}
          </View>
        ) : null}
      </Block>
      <Block style={{ gap: theme.space[5] }}>
        {points.map(({ icon: Icon, title, body }) => (
          <View key={title} style={{ flexDirection: 'row', gap: theme.space[3] }}>
            <Icon size={24} strokeWidth={1.9} color={theme.colors.brand} />
            <View style={{ flex: 1 }}>
              <Text variant="heading">{title}</Text>
              <Text color="inkMuted">{body}</Text>
            </View>
          </View>
        ))}
      </Block>
      {canOpen ? null : (
        <Text color="inkMuted" style={{ padding: theme.space[4] }}>
          {t('create.buyerBody')}
        </Text>
      )}
    </>
  );
}
