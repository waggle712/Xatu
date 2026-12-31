import type { Language } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useServerFlag } from '../../src/features/flags/api';
import { useShopChatUnread } from '../../src/features/shopchat/api';
import {
  Bell,
  ChevronRight,
  Hammer,
  Headset,
  Heart,
  LogOut,
  MapPin,
  MessageCircle,
  Package,
  Palette,
  Pencil,
  Settings,
  ShieldCheck,
  Store,
  User,
  UserCog,
  Users,
} from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View } from 'react-native';
import { useNavScroll, useNavSpace } from '../../src/components/floatingNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MakerAvatar } from '../../src/components/MakerAvatar';
import { MenuGroup, MenuRow } from '../../src/components/Menu';
import { IconButton, Press } from '../../src/components/varor';
import { askSignIn } from '../../src/features/auth/afterSignIn';
import { logout } from '../../src/features/auth/api';
import { useNotifications, useNotificationsEnabled } from '../../src/features/notifications/api';
import { useCheckoutEnabled, useOrders } from '../../src/features/orders/api';
import { useMyShop } from '../../src/features/shop/api';
import { useSavedProducts, useSocialEnabled } from '../../src/features/social/api';
import { useFeatureFlag } from '../../src/lib/analytics';
import { countOf } from '../../src/lib/count';
import { formatIndianPhone } from '../../src/lib/phone';
import { useSession } from '../../src/store/session';

export default function ProfileScreen() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return signedIn ? <Profile /> : <GuestProfile />;
}

/** Someone looking around: how to sign in, how to sell, and what works without an account. */
function GuestProfile() {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const language = useSession((s) => s.language);
  const sellerOnboarding = useFeatureFlag('seller_onboarding');
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ gap: theme.space[2], paddingBottom: theme.space[6] + space }}
        {...navScroll}
      >
        <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
          <View style={{ gap: theme.space[1] }}>
            <Text variant="display" accessibilityRole="header">
              {t('v.profile.guest')}
            </Text>
            <Text color="inkMuted">{t('v.guest.intro')}</Text>
          </View>
          <Button label={t('v.guest.signIn')} onPress={() => askSignIn()} />
        </View>
        {sellerOnboarding ? (
          <ShopBand
            title={t('welcome.maker')}
            body={t('v.profile.makerPitch')}
            onPress={() => router.push('/create')}
          />
        ) : null}
        <MenuGroup title={t('v.profile.app')}>
          <SettingsRow language={language} />
        </MenuGroup>
        <SupportRows />
        <View style={{ padding: theme.space[4] }}>
          <Version />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function SettingsRow({ language }: { language: Language }) {
  const { t } = useTranslation();
  return (
    <MenuRow
      icon={Settings}
      label={t('v.settings.title')}
      value={t(`language.${language}`)}
      onPress={() => router.push('/settings' as never)}
    />
  );
}

function SupportRows() {
  const { t } = useTranslation();
  return (
    <MenuGroup title={t('v.profile.support')}>
      <MenuRow
        icon={Headset}
        label={t('v.help.title')}
        onPress={() => router.push('/help' as never)}
      />
      <MenuRow
        icon={ShieldCheck}
        label={t('v.profile.safety')}
        onPress={() => router.push('/help?topic=safety' as never)}
      />
    </MenuGroup>
  );
}

function Version() {
  const { t } = useTranslation();
  return (
    <Text variant="caption" color="inkMuted">
      {t('v.profile.version', { version: Constants.expoConfig?.version ?? '' })}
    </Text>
  );
}

function Profile() {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  const user = useSession((s) => s.user);
  const language = useSession((s) => s.language);
  const [signingOut, setSigningOut] = useState(false);
  const sellerOnboarding = useFeatureFlag('seller_onboarding');
  const myShop = useMyShop();
  const social = useSocialEnabled();
  const customRequests = useServerFlag('custom_requests');
  const customProducts = useServerFlag('custom_products');
  const alerts = useNotificationsEnabled();
  const ordering = useCheckoutEnabled();
  const inbox = useNotifications();
  const orders = useOrders();
  const saved = useSavedProducts();
  const unread = inbox.data?.unread ?? 0;
  const shopChat = useServerFlag('shop_chat');
  const chatUnread = useShopChatUnread('buyer');
  const name = user?.name ?? t('v.profile.addName');
  const ordersCount = countOf(orders.data?.length, orders.hasNextPage);
  const savedCount = countOf(
    saved.data?.pages.reduce((n, p) => n + p.items.length, 0),
    saved.hasNextPage,
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ gap: theme.space[2], paddingBottom: theme.space[6] + space }}
        {...navScroll}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space[3],
            paddingHorizontal: theme.space[4],
            paddingVertical: theme.space[4],
          }}
        >
          {user?.name ? (
            <MakerAvatar name={user.name} size={64} />
          ) : (
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.colors.blush,
              }}
            >
              <User size={30} strokeWidth={1.8} color={theme.colors.brand} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text
              variant="display"
              accessibilityRole="header"
              numberOfLines={2}
              onPress={user && !user.name ? () => router.push('/profile-edit' as never) : undefined}
            >
              {name}
            </Text>
            <Text color="inkMuted">{user ? formatIndianPhone(user.phone) : ''}</Text>
          </View>
          <IconButton
            label={t('v.profile.edit')}
            icon={<Pencil size={22} color={theme.colors.brand} />}
            onPress={() => router.push('/profile-edit' as never)}
          />
        </View>

        {myShop.data ? (
          <ShopBand
            title={myShop.data.businessName}
            body={t('v.profile.makerDashboard')}
            onPress={() => router.push('/shop')}
          />
        ) : sellerOnboarding && myShop.isSuccess ? (
          <ShopBand
            title={t('welcome.maker')}
            body={t('v.profile.makerPitch')}
            onPress={() => router.push('/shop/new')}
          />
        ) : null}

        <MenuGroup title={t('v.profile.shopping')}>
          {ordering ? (
            <MenuRow
              icon={Package}
              label={t('orders.title')}
              value={ordersCount}
              onPress={() => router.navigate('/orders' as never)}
            />
          ) : null}
          {social ? (
            <MenuRow
              icon={Heart}
              label={t('v.wishlist.title')}
              value={savedCount}
              onPress={() => router.navigate('/wishlist' as never)}
            />
          ) : null}
          {social ? (
            <MenuRow
              icon={Users}
              label={t('social.followingTitle')}
              onPress={() => router.push('/following')}
            />
          ) : null}
          {shopChat ? (
            <MenuRow
              icon={MessageCircle}
              label={t('shopChat.inboxTitle')}
              badge={chatUnread}
              onPress={() => router.push('/messages' as never)}
            />
          ) : null}
          {customProducts ? (
            <MenuRow
              icon={Palette}
              label={t('customise.mine.title')}
              onPress={() => router.push('/customisations' as never)}
            />
          ) : null}
          {customRequests ? (
            <MenuRow
              icon={Hammer}
              label={t('custom.mine.title')}
              onPress={() => router.push('/custom' as never)}
            />
          ) : null}
          {ordering ? (
            <MenuRow
              icon={MapPin}
              label={t('v.addresses.title')}
              onPress={() => router.push('/addresses' as never)}
            />
          ) : null}
        </MenuGroup>

        <MenuGroup title={t('v.profile.app')}>
          {alerts ? (
            <MenuRow
              icon={Bell}
              label={t('notifications.title')}
              badge={unread}
              onPress={() => router.push('/notifications' as never)}
            />
          ) : null}
          <SettingsRow language={language} />
          <MenuRow
            icon={UserCog}
            label={t('v.settings.privacyChoices')}
            onPress={() => router.push('/privacy-choices' as never)}
          />
        </MenuGroup>

        <SupportRows />

        <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
          <Button
            variant="secondary"
            label={t('profile.signOut')}
            icon={<LogOut size={20} color={theme.colors.brand} />}
            loading={signingOut}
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
          />
          <Version />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** The way into the maker's side, on the one dark band of this page. */
function ShopBand({ title, body, onPress }: { title: string; body: string; onPress: () => void }) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${body}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        marginHorizontal: theme.space[4],
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: c.plum,
      }}
    >
      <Store size={26} strokeWidth={1.9} color={c.onPlum} />
      <View style={{ flex: 1 }}>
        <Text variant="heading" color="onPlum">
          {title}
        </Text>
        <Text variant="caption" color="onPlum">
          {body}
        </Text>
      </View>
      <ChevronRight size={22} color={c.onPlum} />
    </Press>
  );
}
