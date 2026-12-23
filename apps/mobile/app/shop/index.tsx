import { APP_NAME } from '@xatu/config/brand';
import { formatPaise, type MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import {
  BadgeCheck,
  CalendarClock,
  Clapperboard,
  ChevronRight,
  Eye,
  IndianRupee,
  type LucideIcon,
  MapPin,
  MessageCircle,
  Package,
  PackagePlus,
  Palette,
  ShoppingBag,
  Store,
  Wallet,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { HexAvatar } from '../../src/components/HexAvatar';
import { EmptyState, ErrorState, OfflineBanner } from '../../src/components/States';
import {
  BrandHeader,
  Card,
  IconBubble,
  Press,
  Rise,
  Skeleton,
  Tag,
} from '../../src/components/varor';
import { SellerProductList, startNewProduct } from '../../src/features/catalog/ProductLists';
import { useMyProducts } from '../../src/features/catalog/api';
import { useFulfilmentEnabled, useSellerOrders } from '../../src/features/fulfilment/api';
import { CoverPhotoEditor } from '../../src/features/media/CoverPhotoEditor';
import { OrderStatusPill } from '../../src/features/orders/parts';
import { useCustomisations } from '../../src/features/customise/api';
import { useServerFlag } from '../../src/features/flags/api';
import { useShopChatUnread } from '../../src/features/shopchat/api';
import { useMyShop, useSellerEarnings, useShopAction } from '../../src/features/shop/api';
import { useFeatureFlag } from '../../src/lib/analytics';
import { errorMessage } from '../../src/lib/errors';
import { useRefreshByUser } from '../../src/lib/useRefreshByUser';
import { shopStatusKey } from '../../src/features/shop/status';
import { useKyc } from '../../src/features/trust/api';

const DETAILS = ['category', 'story'];
const LOCATION = ['area', 'pickup_address', 'location'];

/** Maker dashboard: shop status, today's numbers, quick actions, new orders and products. */
export default function MyShopScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const query = useMyShop();
  const pull = useRefreshByUser(query.refetch);

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader />
      </View>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4], flexGrow: 1 }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <OfflineBanner />
        {query.isPending ? (
          <>
            <Skeleton height={140} radius={24} />
            <Skeleton height={90} radius={20} />
          </>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <EmptyState
            title={t('shop.open')}
            body={t('shop.openBody')}
            action={<Button label={t('shop.open')} onPress={() => router.replace('/shop/new')} />}
          />
        ) : (
          <ShopDashboard shop={query.data} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ShopDashboard({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const submit = useShopAction(shop.id, 'submit');
  const pause = useShopAction(shop.id, 'pause');
  const resume = useShopAction(shop.id, 'resume');
  const pending = submit.isPending || pause.isPending || resume.isPending;
  const error = submit.error ?? pause.error ?? resume.error;
  const missing = shop.missingForSubmit;
  const editable = shop.status !== 'suspended';
  const catalog = useFeatureFlag('catalog');
  const shopChat = useServerFlag('shop_chat');
  const reels = useServerFlag('reels');
  const customProducts = useServerFlag('custom_products');
  const shopChatUnread = useShopChatUnread('seller');
  const fulfilment = useFulfilmentEnabled();
  const live = shop.status !== 'draft' && shop.status !== 'kyc_pending';
  const fresh = useSellerOrders('new');
  const active = useSellerOrders('active');
  const customs = useCustomisations('maker', live && customProducts);
  const newCustoms = (customs.data ?? []).filter((r) => r.status === 'requested').length;
  const earnings = useSellerEarnings(live);
  const products = useMyProducts();
  const kyc = useKyc();
  const liveProducts = (products.data ?? []).filter((p) => p.status === 'active').length;
  const statusTone =
    shop.status === 'active' ? 'sage' : shop.status === 'suspended' ? 'coral' : 'warm';

  const stats: { icon: LucideIcon; label: string; value: string; to?: string }[] = [
    {
      icon: ShoppingBag,
      label: t('v.maker.newOrders'),
      value: String(fresh.data?.length ?? 0),
      to: '/shop/orders',
    },
    {
      icon: Package,
      label: t('v.maker.inProgress'),
      value: String(active.data?.length ?? 0),
      to: '/shop/orders?tab=active',
    },
    {
      icon: IndianRupee,
      label: t('earnings.toBePaid'),
      value: earnings.data
        ? formatPaise(earnings.data.waiting.netPaise + earnings.data.onTheWayPaise)
        : '–',
      to: '/shop/earnings',
    },
    { icon: Store, label: t('v.maker.liveProducts'), value: String(liveProducts) },
  ];
  const actions: { icon: LucideIcon; label: string; onPress: () => void; done?: boolean }[] = [
    ...(catalog && editable
      ? [{ icon: PackagePlus, label: t('catalog.addProduct'), onPress: startNewProduct }]
      : []),
    ...(fulfilment && live
      ? [
          {
            icon: ShoppingBag,
            label: t('sellerOrders.title'),
            onPress: () => router.push('/shop/orders' as never),
          },
        ]
      : []),
    ...(customProducts && live
      ? [
          {
            icon: Palette,
            label:
              newCustoms > 0
                ? t('customise.maker.entryCount', { count: newCustoms })
                : t('customise.maker.entry'),
            onPress: () => router.push('/shop/customisations' as never),
          },
        ]
      : []),
    ...(reels && shop.status === 'active'
      ? [
          {
            icon: Clapperboard,
            label: t('reels.mine.entry'),
            onPress: () => router.push('/my-reels' as never),
          },
        ]
      : []),
    ...(shopChat && live
      ? [
          {
            icon: MessageCircle,
            label:
              shopChatUnread > 0
                ? t('shopChat.rowWithUnread', { count: shopChatUnread })
                : t('shopChat.shopInboxTitle'),
            onPress: () =>
              router.push({ pathname: '/messages', params: { role: 'seller' } } as never),
          },
        ]
      : []),
    ...(editable
      ? [
          {
            icon: Store,
            label: t('shop.sections.details'),
            onPress: () => router.push('/shop/details'),
            done: !missing.some((m) => DETAILS.includes(m)),
          },
          {
            icon: MapPin,
            label: t('shop.sections.location'),
            onPress: () => router.push('/shop/location'),
            done: !missing.some((m) => LOCATION.includes(m)),
          },
          {
            icon: CalendarClock,
            label: t('shop.sections.hours'),
            onPress: () => router.push('/shop/hours'),
            done: !missing.includes('opening_hours'),
          },
          {
            icon: BadgeCheck,
            label: t(
              kyc.data?.status === 'approved'
                ? 'v.trust.kyc.cardVerified'
                : live
                  ? 'v.trust.kyc.title'
                  : 'v.trust.kyc.card',
            ),
            onPress: () => router.push('/shop/kyc' as never),
            done: kyc.data?.status === 'approved',
          },
        ]
      : []),
    ...(shop.status === 'active' || shop.status === 'paused'
      ? [
          {
            icon: Eye,
            label: t('shop.viewPublic'),
            onPress: () => router.push(`/s/${shop.handle}`),
          },
        ]
      : []),
  ];

  return (
    <View style={{ gap: theme.space[4], flexGrow: 1 }}>
      <View style={{ gap: 2 }}>
        <Text variant="display" accessibilityRole="header">
          {t('v.maker.title')}
        </Text>
        <Text color="inkMuted">{t('v.maker.subtitle')}</Text>
      </View>

      <Rise>
        <Card tone={statusTone} style={{ gap: theme.space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <HexAvatar name={shop.businessName} size={56} />
            <View style={{ flex: 1 }}>
              <Text variant="title" numberOfLines={1}>
                {shop.businessName}
              </Text>
              <Text variant="caption" color="inkMuted">
                @{shop.handle}
              </Text>
            </View>
            <Tag
              tone={shop.status === 'active' ? 'brand' : 'warm'}
              label={t(`v.maker.status.${shop.status}`)}
            />
          </View>
          <Text variant="caption" color={shop.status === 'suspended' ? 'critical' : 'inkMuted'}>
            {t(shopStatusKey(shop.status, kyc.data?.status), { app: APP_NAME })}
          </Text>
        </Card>
      </Rise>

      {live ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
          {stats.map((s, i) => (
            <Rise key={s.label} index={i} style={{ width: '47.5%', flexGrow: 1 }}>
              <Card
                onPress={s.to ? () => router.push(s.to as never) : undefined}
                accessibilityLabel={`${s.label}: ${s.value}`}
                style={{ gap: theme.space[1] }}
              >
                <IconBubble size={40}>
                  <s.icon size={20} color={theme.colors.brand} />
                </IconBubble>
                <Text variant="title">{s.value}</Text>
                <Text variant="caption" color="inkMuted">
                  {s.label}
                </Text>
              </Card>
            </Rise>
          ))}
        </View>
      ) : null}

      {missing.length > 0 ? (
        <Card tone="coral" style={{ gap: theme.space[1] }}>
          <Text variant="label">{t('shop.checklist.title')}</Text>
          <Text variant="caption" color="inkMuted">
            {missing.map((m) => t(`shop.checklist.${m}`)).join(' · ')}
          </Text>
        </Card>
      ) : null}

      <View style={{ gap: theme.space[2] }}>
        <Text variant="title">{t('v.maker.quick')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
          {actions.map((a) => (
            // Three across, filling the row; Press styles only its inside, so the width sits here.
            <View key={a.label} style={{ flexBasis: '30%', flexGrow: 1, maxWidth: '32%' }}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={a.label}
                onPress={a.onPress}
                style={{
                  minHeight: 96,
                  padding: theme.space[3],
                  gap: theme.space[2],
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: theme.radius.md,
                  backgroundColor: theme.colors.surfaceRaised,
                  borderWidth: 1,
                  borderColor: a.done === false ? theme.colors.coral : theme.colors.line,
                }}
              >
                <a.icon size={24} color={theme.colors.brand} />
                <Text
                  variant="caption"
                  style={{ textAlign: 'center', fontFamily: 'HindMadurai_600SemiBold' }}
                  numberOfLines={3}
                >
                  {a.label}
                </Text>
              </Press>
            </View>
          ))}
        </View>
      </View>

      {fulfilment && live && (fresh.data?.length ?? 0) > 0 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="title">{t('v.maker.needsReply')}</Text>
          {fresh.data!.slice(0, 3).map((o) => (
            <Card
              key={o.id}
              onPress={() => router.push(`/shop/order/${o.id}` as never)}
              accessibilityLabel={`${o.code}, ${formatPaise(o.totalPaise)}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="label">
                  {o.items.map((i) => `${i.quantity} × ${i.title}`).join(', ')}
                </Text>
                <Text variant="caption" color="inkMuted">
                  {o.code} · {formatPaise(o.totalPaise)}
                </Text>
              </View>
              <OrderStatusPill status={o.status} seller />
              <ChevronRight size={18} color={theme.colors.inkMuted} />
            </Card>
          ))}
        </View>
      ) : null}

      {live ? (
        <Card
          tone="sage"
          onPress={() => router.push('/shop/earnings' as never)}
          accessibilityLabel={t('earnings.title')}
          style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}
        >
          <Wallet size={24} color={theme.colors.brand} />
          <View style={{ flex: 1 }}>
            <Text variant="label">{t('earnings.title')}</Text>
            <Text variant="caption" color="inkMuted">
              {t('v.maker.payoutsBody')}
            </Text>
          </View>
          <ChevronRight size={18} color={theme.colors.inkMuted} />
        </Card>
      ) : null}

      {editable ? <CoverPhotoEditor shop={shop} /> : null}
      {catalog && shop.status !== 'suspended' ? <SellerProductList /> : null}

      {error ? (
        <Text variant="label" color="critical" accessibilityLiveRegion="polite">
          {errorMessage(error, t)}
        </Text>
      ) : null}

      <View style={{ marginTop: 'auto', gap: theme.space[2] }}>
        {shop.status === 'draft' ? (
          <Button
            label={t('shop.submit')}
            disabled={missing.length > 0}
            loading={submit.isPending}
            onPress={() => submit.mutate()}
          />
        ) : null}
        {shop.status === 'active' ? (
          <Button
            variant="secondary"
            label={t('shop.pause')}
            disabled={pending}
            loading={pause.isPending}
            onPress={() => pause.mutate()}
          />
        ) : null}
        {shop.status === 'paused' ? (
          <Button
            label={t('shop.resume')}
            disabled={pending}
            loading={resume.isPending}
            onPress={() => resume.mutate()}
          />
        ) : null}
      </View>
    </View>
  );
}
