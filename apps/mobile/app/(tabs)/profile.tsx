import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useServerFlag } from '../../src/features/flags/api';
import { useShopChatUnread } from '../../src/features/shopchat/api';
import {
  Bell,
  ChevronRight,
  Globe,
  Headset,
  Heart,
  LogOut,
  type LucideIcon,
  MapPin,
  MessageCircle,
  Package,
  Palette,
  Pencil,
  Settings,
  ShieldCheck,
  Store,
  Users,
  Hammer,
} from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, Divider, IconBubble, Press, Rise, Skyline } from '../../src/components/varor';
import { logout } from '../../src/features/auth/api';
import { useFulfilmentEnabled } from '../../src/features/fulfilment/api';
import { useNotifications } from '../../src/features/notifications/api';
import { useOrders } from '../../src/features/orders/api';
import { useMyShop } from '../../src/features/shop/api';
import { useSavedProducts, useSocialEnabled } from '../../src/features/social/api';
import { useFeatureFlag } from '../../src/lib/analytics';
import { countOf } from '../../src/lib/count';
import { formatIndianPhone } from '../../src/lib/phone';
import { useSession } from '../../src/store/session';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const user = useSession((s) => s.user);
  const language = useSession((s) => s.language);
  const [signingOut, setSigningOut] = useState(false);
  const sellerOnboarding = useFeatureFlag('seller_onboarding');
  const myShop = useMyShop();
  const social = useSocialEnabled();
  const customRequests = useServerFlag('custom_requests');
  const customProducts = useServerFlag('custom_products');
  const fulfilment = useFulfilmentEnabled();
  const inbox = useNotifications();
  const orders = useOrders();
  const saved = useSavedProducts();
  const unread = inbox.data?.unread ?? 0;
  const shopChat = useServerFlag('shop_chat');
  const chatUnread = useShopChatUnread('buyer');
  const name = user?.name ?? t('v.profile.guest');
  const initials = name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const stats = [
    {
      label: t('orders.title'),
      value: countOf(orders.data?.length, orders.hasNextPage),
      to: '/orders',
    },
    {
      label: t('v.wishlist.title'),
      value: countOf(
        saved.data?.pages.reduce((n, p) => n + p.items.length, 0),
        saved.hasNextPage,
      ),
      to: '/wishlist',
    },
    { label: t('notifications.title'), value: countOf(inbox.data?.unread), to: '/notifications' },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}>
        <Text variant="display" accessibilityRole="header">
          {t('profile.title')}
        </Text>
        <Rise>
          <Card tone="sage" style={{ gap: theme.space[4] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.colors.marigold,
                }}
              >
                <Text variant="title" color="onMarigold">
                  {initials || '🙂'}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="title" numberOfLines={1}>
                  {name}
                </Text>
                <Text color="inkMuted">{user ? formatIndianPhone(user.phone) : ''}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('v.profile.edit')}
                onPress={() => router.push('/profile-edit' as never)}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.colors.surfaceRaised,
                }}
              >
                <Pencil size={20} color={theme.colors.brand} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
              {stats.map((s) => (
                <Press
                  key={s.label}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.value} ${s.label}`}
                  onPress={() => router.push(s.to as never)}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    paddingVertical: theme.space[2],
                    borderRadius: theme.radius.md,
                    backgroundColor: theme.colors.surfaceRaised,
                  }}
                >
                  <Text variant="title">{s.value}</Text>
                  <Text variant="caption" color="inkMuted" numberOfLines={1}>
                    {s.label}
                  </Text>
                </Press>
              ))}
            </View>
          </Card>
        </Rise>

        {myShop.data ? (
          <Press
            accessibilityRole="button"
            onPress={() => router.push('/shop')}
            style={{
              borderRadius: theme.radius.lg,
              padding: theme.space[4],
              backgroundColor: theme.colors.marigold,
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
            }}
          >
            <Store size={26} color={theme.colors.onMarigold} />
            <View style={{ flex: 1 }}>
              <Text variant="heading" color="onMarigold">
                {t('v.profile.makerDashboard')}
              </Text>
              <Text variant="caption" color="onMarigold">
                {myShop.data.businessName}
              </Text>
            </View>
            <ChevronRight size={22} color={theme.colors.onMarigold} />
          </Press>
        ) : sellerOnboarding && myShop.isSuccess ? (
          <Press
            accessibilityRole="button"
            onPress={() => router.push('/shop/new')}
            style={{
              borderRadius: theme.radius.lg,
              padding: theme.space[4],
              backgroundColor: theme.colors.coralSoft,
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
            }}
          >
            <Store size={26} color={theme.colors.critical} />
            <View style={{ flex: 1 }}>
              <Text variant="heading">{t('welcome.maker')}</Text>
              <Text variant="caption" color="inkMuted">
                {t('v.profile.makerPitch')}
              </Text>
            </View>
            <ChevronRight size={22} color={theme.colors.ink} />
          </Press>
        ) : null}

        <Group title={t('v.profile.shopping')}>
          <Item
            icon={Package}
            label={t('orders.title')}
            onPress={() => router.push('/orders' as never)}
          />
          {social ? (
            <Item
              icon={Heart}
              label={t('v.wishlist.title')}
              onPress={() => router.navigate('/wishlist' as never)}
            />
          ) : null}
          {social ? (
            <Item
              icon={Users}
              label={t('social.followingTitle')}
              onPress={() => router.push('/following')}
            />
          ) : null}
          {shopChat ? (
            <Item
              icon={MessageCircle}
              label={
                chatUnread > 0
                  ? t('shopChat.rowWithUnread', { count: chatUnread })
                  : t('shopChat.inboxTitle')
              }
              onPress={() => router.push('/messages' as never)}
            />
          ) : null}
          {customProducts ? (
            <Item
              icon={Palette}
              label={t('customise.mine.title')}
              onPress={() => router.push('/customisations' as never)}
            />
          ) : null}
          {customRequests ? (
            <Item
              icon={Hammer}
              label={t('custom.mine.title')}
              onPress={() => router.push('/custom' as never)}
            />
          ) : null}
          <Item
            icon={MapPin}
            label={t('v.addresses.title')}
            onPress={() => router.push('/addresses' as never)}
          />
        </Group>

        <Group title={t('v.profile.app')}>
          {fulfilment ? (
            <Item
              icon={Bell}
              label={t('notifications.title')}
              badge={unread}
              onPress={() => router.push('/notifications' as never)}
            />
          ) : null}
          <Item
            icon={Globe}
            label={t('profile.language')}
            value={t(`language.${language}`)}
            onPress={() => router.push('/settings' as never)}
          />
          <Item
            icon={Settings}
            label={t('v.settings.title')}
            onPress={() => router.push('/settings' as never)}
          />
        </Group>

        <Group title={t('v.profile.support')}>
          <Item
            icon={Headset}
            label={t('v.help.title')}
            onPress={() => router.push('/help' as never)}
          />
          <Item
            icon={ShieldCheck}
            label={t('v.profile.safety')}
            onPress={() => router.push('/help?topic=safety' as never)}
          />
        </Group>

        <Pressable
          accessibilityRole="button"
          disabled={signingOut}
          onPress={() =>
            Alert.alert(t('v.profile.signOutTitle'), t('v.profile.signOutBody'), [
              { text: t('v.cancel'), style: 'cancel' },
              {
                text: t('profile.signOut'),
                style: 'destructive',
                onPress: () => {
                  setSigningOut(true);
                  void logout();
                },
              },
            ])
          }
          style={{
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.space[2],
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: theme.colors.critical,
          }}
        >
          {signingOut ? (
            <ActivityIndicator color={theme.colors.critical} />
          ) : (
            <LogOut size={20} color={theme.colors.critical} />
          )}
          <Text variant="heading" color="critical">
            {t('profile.signOut')}
          </Text>
        </Pressable>
        <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
          {t('v.profile.version', { version: '0.1.0' })}
        </Text>
        <Skyline height={70} variant="line" />
      </ScrollView>
    </SafeAreaView>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme();
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean);
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="label" color="inkMuted">
        {title}
      </Text>
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        {items.map((c, i) => (
          <View key={i}>
            {i > 0 ? <Divider /> : null}
            {c}
          </View>
        ))}
      </Card>
    </View>
  );
}

function Item({
  icon: Icon,
  label,
  value,
  badge,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  value?: string;
  badge?: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, value, badge ? String(badge) : null].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 60,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
        backgroundColor: pressed ? theme.colors.surfaceWarm : 'transparent',
      })}
    >
      <IconBubble size={38}>
        <Icon size={19} color={theme.colors.brand} />
      </IconBubble>
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
      {value ? <Text color="inkMuted">{value}</Text> : null}
      {badge ? (
        <View
          style={{
            minWidth: 22,
            height: 22,
            borderRadius: 11,
            paddingHorizontal: 6,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.coral,
          }}
        >
          <Text variant="caption" style={{ color: '#fff', fontSize: 11, lineHeight: 14 }}>
            {String(badge)}
          </Text>
        </View>
      ) : null}
      <ChevronRight size={20} color={theme.colors.inkMuted} />
    </Pressable>
  );
}
