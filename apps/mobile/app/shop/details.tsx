import type { MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ToggleRow } from '../../src/components/Rows';
import { SimplePage } from '../../src/components/SimplePage';
import { ErrorState, LoadingState, OfflineBanner } from '../../src/components/States';
import { TextField } from '../../src/components/TextField';
import { Block, Divider, SectionTitle } from '../../src/components/varor';
import { CategoryChips } from '../../src/features/shop/CategoryChips';
import { useShopEditor } from '../../src/features/shop/useShopEditor';
import { errorMessage } from '../../src/lib/errors';

export default function ShopDetails() {
  const { t } = useTranslation();
  const { query, shop } = useShopEditor();
  if (!shop) {
    return (
      <SimplePage title={t('shop.details.title')}>
        <OfflineBanner />
        {query.isPending ? (
          <LoadingState />
        ) : (
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        )}
      </SimplePage>
    );
  }
  return <DetailsForm shop={shop} />;
}

function DetailsForm({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { update, save } = useShopEditor();
  const [businessName, setName] = useState(shop.businessName);
  const [categoryId, setCategoryId] = useState(shop.categoryId);
  const [storyEn, setStoryEn] = useState(shop.storyEn ?? '');
  const [storyTa, setStoryTa] = useState(shop.storyTa ?? '');
  const [pickupAvailable, setPickup] = useState(shop.pickupAvailable);
  const [localDelivery, setLocal] = useState(shop.localDelivery);
  const [fee, setFee] = useState(String(Math.round(shop.localDeliveryFeePaise / 100)));
  const feeRupees = /^\d{1,4}$/.test(fee.trim()) ? Number(fee.trim()) : NaN;
  const feeValid =
    !localDelivery || (Number.isInteger(feeRupees) && feeRupees >= 0 && feeRupees <= 1000);

  return (
    <SimplePage
      title={t('shop.details.title')}
      flush
      footer={
        <>
          {update.isError ? (
            <Text variant="label" color="critical" accessibilityLiveRegion="polite">
              {errorMessage(update.error, t)}
            </Text>
          ) : null}
          <Button
            label={t('shop.save')}
            loading={update.isPending}
            disabled={businessName.trim().length < 2 || !feeValid}
            onPress={() =>
              save({
                businessName: businessName.trim(),
                ...(categoryId ? { categoryId } : {}),
                storyEn: storyEn.trim() || null,
                storyTa: storyTa.trim() || null,
                pickupAvailable,
                localDelivery,
                ...(localDelivery ? { localDeliveryFeePaise: feeRupees * 100 } : {}),
              })
            }
          />
        </>
      }
    >
      <OfflineBanner />
      <Block style={{ gap: theme.space[4] }}>
        <TextField
          label={t('shop.new.name')}
          defaultValue={shop.businessName}
          onChangeText={setName}
          maxLength={60}
        />
        <CategoryChips label={t('shop.new.category')} value={categoryId} onChange={setCategoryId} />
      </Block>
      <Block style={{ gap: theme.space[4] }}>
        <SectionTitle title={t('shop.public.story')} subtitle={t('shop.details.storyHint')} />
        <TextField
          label={t('shop.details.storyEn')}
          defaultValue={shop.storyEn ?? ''}
          onChangeText={setStoryEn}
          multiline
          maxLength={600}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
        />
        <TextField
          label={t('shop.details.storyTa')}
          defaultValue={shop.storyTa ?? ''}
          onChangeText={setStoryTa}
          multiline
          maxLength={600}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
        />
      </Block>
      <Block style={{ gap: theme.space[2] }}>
        <SectionTitle title={t('catalog.details.fulfilment')} />
        <ToggleRow label={t('shop.details.pickup')} value={pickupAvailable} onChange={setPickup} />
        <Divider />
        <ToggleRow
          label={t('shop.details.localDelivery')}
          value={localDelivery}
          onChange={setLocal}
        />
        {localDelivery ? (
          <TextField
            label={t('shop.details.deliveryFee')}
            value={fee}
            onChangeText={setFee}
            keyboardType="number-pad"
            maxLength={4}
            prefix={<Text>₹</Text>}
            error={feeValid ? null : t('shop.details.deliveryFeeError')}
          />
        ) : null}
      </Block>
    </SimplePage>
  );
}
