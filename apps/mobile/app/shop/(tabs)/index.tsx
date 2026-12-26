import { APP_NAME } from '@xatu/config/brand';
import { formatPaise, type MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ArrowRight, Check, ChevronRight, Eye } from 'lucide-react-native';
import { Fragment } from 'react';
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
import { useMyProducts } from '../../../src/features/catalog/api';
import { useFulfilmentEnabled, useSellerOrders } from '../../../src/features/fulfilment/api';
import { useSellerEarnings, useShopAction } from '../../../src/features/shop/api';
import { MakerPage } from '../../../src/features/shop/MakerPage';
import { SellerOrderRow } from '../../../src/features/shop/SellerOrderRow';
import { shopStatusKey } from '../../../src/features/shop/status';
import { FromBuyers, isLive, SellMore } from '../../../src/features/shop/tools';
import { useKyc } from '../../../src/features/trust/api';
import { errorMessage } from '../../../src/lib/errors';

const DETAILS = ['category', 'story'];
const LOCATION = ['area', 'pickup_address', 'location'];

/** The maker's first page: what needs an answer now, today's numbers, then ways to sell more. */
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

  return (
    <>
      <Block style={{ gap: theme.space[2] }}>
        <Tag
          tone={
            shop.status === 'active' ? 'sage' : shop.status === 'suspended' ? 'critical' : 'warm'
          }
          label={t(`v.maker.status.${shop.status}`)}
        />
        <Text color={shop.status === 'suspended' ? 'critical' : 'ink'}>
          {t(shopStatusKey(shop.status, kyc.data?.status), { app: APP_NAME })}
        </Text>
      </Block>

      {shop.status === 'draft' || shop.missingForSubmit.length > 0 || !live ? (
        <Setup shop={shop} />
      ) : null}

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

      {live ? <Numbers /> : null}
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
  const orders = useFulfilmentEnabled();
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
    // Before ordering opens only the products are worth counting.
  ].filter((s) => orders || s.to === '/shop/products');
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
      {orders ? (
        <>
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
        </>
      ) : null}
    </Band>
  );
}

/** Before the shop opens: the steps left, in the order they are easiest to do. */
function Setup({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const kyc = useKyc();
  const submit = useShopAction(shop.id, 'submit');
  const missing = shop.missingForSubmit;
  const steps = [
    {
      label: t('shop.sections.details'),
      to: '/shop/details',
      done: !missing.some((m) => DETAILS.includes(m)),
    },
    {
      label: t('shop.sections.location'),
      to: '/shop/location',
      done: !missing.some((m) => LOCATION.includes(m)),
    },
    {
      label: t('shop.sections.hours'),
      to: '/shop/hours',
      done: !missing.includes('opening_hours'),
    },
    {
      label: t('v.trust.kyc.card'),
      to: '/shop/kyc',
      done: kyc.data?.status === 'approved',
    },
  ];
  const done = steps.filter((s) => s.done).length;
  return (
    <Band style={{ paddingBottom: theme.space[4] }}>
      <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[2] }}>
        <Text variant="title" accessibilityRole="header">
          {t('v.maker.setup')}
        </Text>
        <Text color="inkMuted">{t('v.maker.setupDone', { done, total: steps.length })}</Text>
        <View style={{ flexDirection: 'row', gap: 4 }} accessible={false}>
          {steps.map((s, i) => (
            <View
              key={s.to}
              style={{
                flex: 1,
                height: 4,
                borderRadius: 2,
                backgroundColor: i < done ? c.brandFill : c.line,
              }}
            />
          ))}
        </View>
      </View>
      <View style={{ paddingTop: theme.space[2] }}>
        {steps.map((s) => (
          <Pressable
            key={s.to}
            accessibilityRole="button"
            accessibilityLabel={`${s.label}, ${t(s.done ? 'v.maker.stepDone' : 'v.maker.stepLeft')}`}
            onPress={() => router.push(s.to as never)}
            style={({ pressed }) => ({
              minHeight: 56,
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[3],
              paddingHorizontal: theme.space[4],
              backgroundColor: pressed ? c.surface : 'transparent',
            })}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: s.done ? 0 : 1.5,
                borderColor: c.taupe,
                backgroundColor: s.done ? c.brandFill : 'transparent',
              }}
            >
              {s.done ? <Check size={15} strokeWidth={3} color={c.surfaceRaised} /> : null}
            </View>
            <Text weight={500} color={s.done ? 'inkMuted' : 'ink'} style={{ flex: 1 }}>
              {s.label}
            </Text>
            <ArrowRight size={20} color={s.done ? c.inkMuted : c.brand} />
          </Pressable>
        ))}
      </View>
      {missing.length > 0 ? (
        <Text
          variant="caption"
          color="inkMuted"
          style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[1] }}
        >
          {`${t('shop.checklist.title')}: ${missing.map((m) => t(`shop.checklist.${m}`)).join(', ')}`}
        </Text>
      ) : null}
      {shop.status === 'draft' ? (
        <View style={{ padding: theme.space[4], paddingBottom: 0, gap: theme.space[2] }}>
          {submit.error ? (
            <Text variant="label" color="critical" accessibilityLiveRegion="polite">
              {errorMessage(submit.error, t)}
            </Text>
          ) : null}
          <Button
            label={t('shop.submit')}
            disabled={missing.length > 0}
            loading={submit.isPending}
            onPress={() => submit.mutate()}
          />
        </View>
      ) : null}
    </Band>
  );
}
