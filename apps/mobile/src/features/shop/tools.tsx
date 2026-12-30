import type { MyShop } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import {
  BarChart3,
  CalendarHeart,
  Clapperboard,
  Flame,
  Hammer,
  ImagePlus,
  type LucideIcon,
  MessageCircle,
  Package,
  PackagePlus,
  Palette,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { CountBadge, MenuGroup, MenuRow } from '../../components/Menu';
import { Band } from '../../components/varor';
import { useFeatureFlag } from '../../lib/analytics';
import { startNewProduct } from '../catalog/ProductLists';
import { useCustomisations } from '../customise/api';
import { useServerFlag } from '../flags/api';
import { useShopChatUnread } from '../shopchat/api';

/** Open for buyers, or was: not while the shop is still being set up or checked. */
export const isLive = (shop: MyShop) => shop.status !== 'draft' && shop.status !== 'kyc_pending';

/** The three things makers open the app for, one tap away. Nothing here before it can be used. */
export function Shortcuts({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  // Large text breaks words in a third of the width: the buttons then stand under each other.
  const large = useWindowDimensions().fontScale >= 1.4;
  const live = isLive(shop);
  const catalog = useFeatureFlag('catalog');
  const shopChat = useServerFlag('shop_chat');
  const unread = useShopChatUnread('seller');
  const list: { icon: LucideIcon; label: string; badge?: number; onPress: () => void }[] = [
    ...(live && shopChat
      ? [
          {
            icon: MessageCircle,
            label: t('shopChat.shopInboxTitle'),
            badge: unread,
            onPress: () =>
              router.push({ pathname: '/messages', params: { role: 'seller' } } as never),
          },
        ]
      : []),
    ...(catalog && shop.status !== 'suspended'
      ? [{ icon: PackagePlus, label: t('catalog.addProduct'), onPress: startNewProduct }]
      : []),
    ...(catalog
      ? [
          {
            icon: Package,
            label: t('v.maker.myProducts'),
            onPress: () => router.navigate('/shop/products' as never),
          },
        ]
      : []),
  ];
  if (list.length === 0) return null;
  return (
    <Band tone="plain" style={{ paddingVertical: theme.space[2] }}>
      <View
        style={{
          flexDirection: large ? 'column' : 'row',
          gap: theme.space[2],
          paddingHorizontal: theme.space[4],
        }}
      >
        {list.map(({ icon: Icon, label, badge, onPress }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={badge ? `${label}, ${badge}` : label}
            onPress={onPress}
            style={({ pressed }) => ({
              flex: large ? undefined : 1,
              minHeight: large ? 56 : 92,
              flexDirection: large ? 'row' : 'column',
              alignItems: 'center',
              justifyContent: large ? 'flex-start' : 'center',
              gap: large ? theme.space[4] : theme.space[2],
              paddingVertical: theme.space[2],
              paddingHorizontal: large ? theme.space[4] : theme.space[2],
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: pressed ? theme.colors.surface : theme.colors.surfaceRaised,
            })}
          >
            <View>
              <Icon size={24} strokeWidth={1.9} color={theme.colors.brand} />
              {badge ? (
                <View style={{ position: 'absolute', top: -10, left: 14 }}>
                  <CountBadge count={badge} />
                </View>
              ) : null}
            </View>
            <Text
              variant="caption"
              weight={600}
              style={large ? { flex: 1 } : { textAlign: 'center' }}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Band>
  );
}

/** What buyers have asked the maker besides messages: changes to a product, things to make. */
export function FromBuyers({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const live = isLive(shop);
  const customProducts = useServerFlag('custom_products');
  const customRequests = useServerFlag('custom_requests');
  const customs = useCustomisations('maker', live && customProducts);
  const waiting = (customs.data ?? []).filter((r) => r.status === 'requested').length;
  if (!live) return null;
  return (
    <MenuGroup title={t('v.maker.fromBuyers')}>
      {customProducts ? (
        <MenuRow
          icon={Palette}
          label={t('customise.maker.entry')}
          body={t('customise.maker.subtitle')}
          badge={waiting}
          onPress={() => router.push('/shop/customisations' as never)}
        />
      ) : null}
      {customRequests && shop.status === 'active' ? (
        <MenuRow
          icon={Hammer}
          label={t('custom.maker.entry')}
          body={t('custom.maker.subtitle')}
          onPress={() => router.push('/shop/requests' as never)}
        />
      ) : null}
    </MenuGroup>
  );
}

/** Ways to put something in front of buyers. Each is there only while it can be used. */
export function SellMore({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const freshToday = useServerFlag('fresh_today');
  const reels = useServerFlag('reels');
  const collections = useServerFlag('collections');
  const festivals = useServerFlag('festival_preorders');
  const active = shop.status === 'active';
  return (
    <MenuGroup title={t('v.maker.sellMore')}>
      {freshToday && active ? (
        <MenuRow
          icon={Flame}
          label={t('fresh.post.entry')}
          body={t('fresh.post.entryBody')}
          onPress={() => router.push('/post-batch' as never)}
        />
      ) : null}
      {reels && active ? (
        <MenuRow
          icon={Clapperboard}
          label={t('reels.post.entry')}
          body={t('reels.post.entryBody')}
          onPress={() => router.push('/reel-new' as never)}
        />
      ) : null}
      {reels && active ? (
        <MenuRow
          icon={BarChart3}
          label={t('reels.mine.entry')}
          body={t('reels.mine.entryBody')}
          onPress={() => router.push('/my-reels' as never)}
        />
      ) : null}
      {collections && active ? (
        <MenuRow
          icon={ImagePlus}
          label={t('collections.mine.entry')}
          body={t('collections.mine.entryBody')}
          onPress={() => router.push('/my-collections' as never)}
        />
      ) : null}
      {festivals && active ? (
        <MenuRow
          icon={CalendarHeart}
          label={t('festival.maker.title')}
          body={t('festival.maker.entry')}
          onPress={() => router.push('/shop/preorders' as never)}
        />
      ) : null}
    </MenuGroup>
  );
}
