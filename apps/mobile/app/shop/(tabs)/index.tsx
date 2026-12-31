import { APP_NAME } from '@xatu/config/brand';
import { formatPaise, type MyShop } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router, useFocusEffect } from 'expo-router';
import { ChevronRight, Eye } from 'lucide-react-native';
import { Fragment, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import {
  Band,
  Block,
  BrandHeader,
  Divider,
  IconButton,
  SectionTitle,
  Tag,
} from '../../../src/components/varor';
import { useQueryClient } from '@tanstack/react-query';
import { useMyProducts } from '../../../src/features/catalog/api';
import { useFulfilmentEnabled, useSellerOrders } from '../../../src/features/fulfilment/api';
import { shopKeys, useSellerEarnings } from '../../../src/features/shop/api';
import { MakerPage } from '../../../src/features/shop/MakerPage';
import { SellerOrderRow } from '../../../src/features/shop/SellerOrderRow';
import { ReviewAnswer } from '../../../src/features/shop/ReviewAnswer';
import { SetupList } from '../../../src/features/shop/SetupList';
import { shopStage } from '../../../src/features/shop/status';
import { FromBuyers, isLive, SellMore, Shortcuts } from '../../../src/features/shop/tools';
import { trustKeys, useKyc } from '../../../src/features/trust/api';

/** The maker's first page: what needs an answer now, the three things makers do most, then today's numbers. */
export default function MakerHome() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <MakerPage
      header={(shop) => (
        <BrandHeader
          title={shop.businessName}
          right={
            shop.status === 'active' || shop.status === 'paused' ? (
              <IconButton
                label={t('shop.viewPublic')}
                icon={<Eye size={23} color={theme.colors.ink} />}
                onPress={() => router.push(`/s/${shop.handle}`)}
              />
            ) : undefined
          }
        />
      )}
    >
      {(shop) => <Dashboard shop={shop} />}
    </MakerPage>
  );
}

function Dashboard({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const live = isLive(shop);
  const fulfilment = useFulfilmentEnabled();
  const kyc = useKyc();
  const fresh = useSellerOrders('new');
  const waiting = fulfilment && live ? (fresh.data ?? []) : [];
  const stage = shopStage(shop.status, kyc.data);
  // Staff decide while the maker is elsewhere: ask again each time this page is looked at.
  const qc = useQueryClient();
  useFocusEffect(
    useCallback(() => {
      void qc.invalidateQueries({ queryKey: shopKeys.mine });
      void qc.invalidateQueries({ queryKey: trustKeys.kyc });
    }, [qc]),
  );

  return (
    <>
      <Block tone="plain" style={{ gap: theme.space[2], paddingVertical: theme.space[2] }}>
        <Tag
          tone={
            stage === 'active'
              ? 'sage'
              : stage === 'suspended' || stage === 'refused'
                ? 'critical'
                : 'warm'
          }
          label={t(`v.maker.status.${stage}`)}
        />
        <Text color={shop.status === 'suspended' ? 'critical' : 'ink'}>
          {t(`shop.status.${stage}`, { app: APP_NAME })}
        </Text>
      </Block>

      <ReviewAnswer shop={shop} kyc={kyc.data} />
      {live ? null : <SetupList shop={shop} />}

      {waiting.length > 0 ? (
        <Band style={{ paddingBottom: 0 }}>
          <View style={{ paddingHorizontal: theme.space[4] }}>
            <SectionTitle
              title={t('v.maker.needsReply')}
              action={waiting.length > 3 ? t('v.maker.allOrders') : undefined}
              onAction={() => router.navigate('/shop/orders' as never)}
            />
          </View>
          {waiting.slice(0, 3).map((o, i) => (
            <Fragment key={o.id}>
              {i > 0 ? <Divider /> : null}
              <SellerOrderRow order={o} />
            </Fragment>
          ))}
        </Band>
      ) : null}

      <Shortcuts shop={shop} />
      {live && fulfilment ? <Numbers /> : null}
      <FromBuyers shop={shop} />
      <SellMore shop={shop} />
    </>
  );
}

/** Three counts side by side and the money on its way. Each opens the page behind it. */
function Numbers() {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const fresh = useSellerOrders('new');
  const active = useSellerOrders('active');
  const products = useMyProducts();
  const earnings = useSellerEarnings();
  const count = (n?: number) => (n === undefined ? '–' : String(n));
  const stats = [
    { label: t('v.maker.newOrders'), value: count(fresh.data?.length), to: '/shop/orders?tab=new' },
    {
      label: t('v.maker.inProgress'),
      value: count(active.data?.length),
      to: '/shop/orders?tab=active',
    },
    {
      label: t('v.maker.liveProducts'),
      value: count(products.data?.filter((p) => p.status === 'active').length),
      to: '/shop/products',
    },
  ];
  const due = earnings.data
    ? formatPaise(earnings.data.waiting.netPaise + earnings.data.onTheWayPaise)
    : '–';
  return (
    <Band style={{ paddingVertical: 0 }}>
      <View style={{ flexDirection: 'row' }}>
        {stats.map((s, i) => (
          <Pressable
            key={s.label}
            accessibilityRole="button"
            accessibilityLabel={`${s.label}: ${s.value}`}
            onPress={() => router.navigate(s.to as never)}
            style={({ pressed }) => ({
              flex: 1,
              paddingVertical: theme.space[4],
              paddingHorizontal: theme.space[3],
              paddingLeft: i === 0 ? theme.space[4] : theme.space[3],
              borderLeftWidth: i === 0 ? 0 : 1,
              borderLeftColor: c.line,
              backgroundColor: pressed ? c.surface : 'transparent',
            })}
          >
            <Text variant="hero">{s.value}</Text>
            <Text variant="caption" color="inkMuted">
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <Divider />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('earnings.toBePaid')}: ${due}`}
        onPress={() => router.navigate('/shop/earnings' as never)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[2],
          padding: theme.space[4],
          backgroundColor: pressed ? c.surface : 'transparent',
        })}
      >
        <Text style={{ flex: 1 }}>{t('earnings.toBePaid')}</Text>
        <Text variant="title">{due}</Text>
        <ChevronRight size={20} color={c.inkMuted} />
      </Pressable>
    </Band>
  );
}
