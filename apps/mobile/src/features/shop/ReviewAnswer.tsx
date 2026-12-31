import type { KycView, MyShop } from '@xatu/shared';
import { Button, Text } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Block } from '../../components/varor';
import { turnedDown } from './status';

/** What staff wrote to this maker and what to do about it. Nothing when there is nothing to answer. */
export function ReviewAnswer({ shop, kyc }: { shop: MyShop; kyc: KycView | undefined }) {
  const { t } = useTranslation();
  const help = (
    <Button
      variant="secondary"
      label={t('v.maker.answer.help')}
      onPress={() => router.push('/help' as never)}
    />
  );
  if (shop.status === 'suspended') {
    return (
      <Block>
        <Text variant="heading" accessibilityRole="header">
          {t('v.maker.answer.suspended')}
        </Text>
        {shop.suspensionReason ? <Text>{shop.suspensionReason}</Text> : null}
        {help}
      </Block>
    );
  }
  const back = turnedDown(kyc);
  if (!back) return null;
  return (
    <Block>
      <Text variant="heading" accessibilityRole="header">
        {t(`v.maker.answer.${back}`)}
      </Text>
      {kyc?.rejectionReason ? <Text>{kyc.rejectionReason}</Text> : null}
      <Text variant="label" color="inkMuted">
        {t(`v.maker.answer.${back}Body`)}
      </Text>
      <Button
        label={t(back === 'changes' ? 'v.maker.answer.correct' : 'v.maker.answer.again')}
        onPress={() => router.push('/shop/kyc' as never)}
        {...(back === 'refused' && { variant: 'secondary' as const })}
      />
      {back === 'refused' ? help : null}
    </Block>
  );
}
