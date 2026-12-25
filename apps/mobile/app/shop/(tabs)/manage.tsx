import type { MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import {
  BadgeCheck,
  CalendarClock,
  Eye,
  Headset,
  MapPin,
  ShoppingBag,
  Store,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { MenuGroup, MenuRow } from '../../../src/components/Menu';
import { Block, PageTitle } from '../../../src/components/varor';
import { CoverPhotoEditor } from '../../../src/features/media/CoverPhotoEditor';
import { useShopAction } from '../../../src/features/shop/api';
import { MakerPage } from '../../../src/features/shop/MakerPage';
import { isLive } from '../../../src/features/shop/tools';
import { useKyc } from '../../../src/features/trust/api';
import { errorMessage } from '../../../src/lib/errors';

/** The shop itself: how it looks, where and when it is open, the checks, and taking a break. */
export default function ManageShop() {
  const theme = useTheme();
  return (
    <MakerPage
      header={(shop) => (
        <View style={{ paddingVertical: theme.space[3] }}>
          <PageTitle title={shop.businessName} subtitle={`@${shop.handle}`} />
        </View>
      )}
    >
      {(shop) => <Manage shop={shop} />}
    </MakerPage>
  );
}

function Manage({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const kyc = useKyc();
  const editable = shop.status !== 'suspended';
  const open = shop.status === 'active' || shop.status === 'paused';
  return (
    <>
      {editable ? (
        <Block>
          <CoverPhotoEditor shop={shop} />
        </Block>
      ) : null}
      <MenuGroup title={t('v.maker.shopPage')}>
        {open ? (
          <MenuRow
            icon={Eye}
            label={t('shop.viewPublic')}
            onPress={() => router.push(`/s/${shop.handle}`)}
          />
        ) : null}
        {editable ? (
          <MenuRow
            icon={Store}
            label={t('shop.sections.details')}
            onPress={() => router.push('/shop/details')}
          />
        ) : null}
        {editable ? (
          <MenuRow
            icon={MapPin}
            label={t('shop.sections.location')}
            value={shop.areaName ?? undefined}
            onPress={() => router.push('/shop/location')}
          />
        ) : null}
        {editable ? (
          <MenuRow
            icon={CalendarClock}
            label={t('shop.sections.hours')}
            onPress={() => router.push('/shop/hours')}
          />
        ) : null}
        {editable ? (
          <MenuRow
            icon={BadgeCheck}
            label={t(isLive(shop) ? 'v.trust.kyc.title' : 'v.trust.kyc.card')}
            body={kyc.data ? t(`v.trust.kyc.status.${kyc.data.status}`) : undefined}
            onPress={() => router.push('/shop/kyc' as never)}
          />
        ) : null}
      </MenuGroup>
      {open ? <TakeABreak shop={shop} /> : null}
      <MenuGroup>
        <MenuRow
          icon={ShoppingBag}
          label={t('v.maker.toShopping')}
          onPress={() => router.navigate('/home')}
        />
        <MenuRow
          icon={Headset}
          label={t('v.help.title')}
          onPress={() => router.push('/help' as never)}
        />
      </MenuGroup>
    </>
  );
}

function TakeABreak({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const pause = useShopAction(shop.id, 'pause');
  const resume = useShopAction(shop.id, 'resume');
  const paused = shop.status === 'paused';
  const act = paused ? resume : pause;
  const error = pause.error ?? resume.error;
  return (
    <Block>
      <Text variant="title" accessibilityRole="header">
        {t(paused ? 'v.maker.pausedTitle' : 'v.maker.pauseTitle')}
      </Text>
      <Text color="inkMuted">{t(paused ? 'v.maker.pausedBody' : 'v.maker.pauseBody')}</Text>
      {error ? (
        <Text variant="label" color="critical" accessibilityLiveRegion="polite">
          {errorMessage(error, t)}
        </Text>
      ) : null}
      <Button
        variant={paused ? 'primary' : 'secondary'}
        label={t(paused ? 'shop.resume' : 'shop.pause')}
        loading={act.isPending}
        onPress={() => act.mutate()}
      />
    </Block>
  );
}
