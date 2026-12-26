import { formatPaise, PREORDER_MAX_SLOTS } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { EmptyState, ErrorState, LoadingState } from '../../src/components/States';
import { TextField } from '../../src/components/TextField';
import { Card, SectionTitle, Tag } from '../../src/components/varor';
import { useMyProducts, useSellerProduct } from '../../src/features/catalog/api';
import { useProductTitle } from '../../src/features/catalog/useProductTitle';
import { dayFromToday, newKey } from '../../src/features/customs/api';
import {
  useClosePreorder,
  useFestivals,
  useMyPreorders,
  useOpenPreorder,
} from '../../src/features/festivals/api';
import { shortDate } from '../../src/lib/dates';
import { useServerFlag } from '../../src/features/flags/api';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';

/** A row of choice chips (48dp touch targets). */
function Chips<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
      {props.options.map((o) => (
        <Chip
          key={o.value}
          accessibilityRole="radio"
          label={o.label}
          selected={props.value === o.value}
          onPress={() => props.onChange(o.value)}
        />
      ))}
    </View>
  );
}

/** The maker's festival pre-orders (prompt 27): open a window, see what sold, close it. */
export default function MyPreorders() {
  const { t } = useTranslation();
  const nameOf = useProductTitle();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const on = useServerFlag('festival_preorders');
  const mine = useMyPreorders(on);
  const festivals = useFestivals(on);
  const products = useMyProducts();
  const open = useOpenPreorder();
  const close = useClosePreorder();
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [variantId, setVariantId] = useState<string | null>(null);
  const [cap, setCap] = useState('20');
  const [days, setDays] = useState('7');
  const [key, setKey] = useState(newKey);
  const product = useSellerProduct(productId ?? '', false, !!productId);
  const live = (products.data ?? []).filter((p) => p.status === 'active' && nameOf(p));
  const variants = productId ? (product.data?.variants ?? []) : [];

  function submit() {
    const slotCap = Number(cap);
    const ahead = Number(days);
    if (!campaignId || !productId || !variantId) {
      Alert.alert(t('festival.maker.pickAll'));
      return;
    }
    if (!Number.isInteger(slotCap) || slotCap < 1 || slotCap > PREORDER_MAX_SLOTS) {
      Alert.alert(t('festival.maker.capRange', { max: PREORDER_MAX_SLOTS }));
      return;
    }
    open.mutate(
      {
        input: {
          campaignId,
          productId,
          variantId,
          slotCap,
          fulfilmentDate: dayFromToday(Math.max(1, Math.min(60, ahead || 1))),
        },
        key,
      },
      {
        onSuccess: () => {
          setKey(newKey());
          setProductId(null);
          setVariantId(null);
        },
        onError: (err) => Alert.alert(t('festival.maker.openFailed'), errorMessage(err, t)),
      },
    );
  }

  if (!on) {
    return (
      <SimplePage title={t('festival.maker.title')}>
        <EmptyState title={t('states.notOpenTitle')} body={t('festival.unavailable')} />
      </SimplePage>
    );
  }
  return (
    <SimplePage title={t('festival.maker.title')} subtitle={t('festival.maker.subtitle')}>
      <SectionTitle title={t('festival.maker.mine')} />
      {mine.isPending ? (
        <LoadingState />
      ) : mine.isError ? (
        <ErrorState message={errorMessage(mine.error, t)} onRetry={() => void mine.refetch()} />
      ) : mine.data.length === 0 ? (
        <Text color="inkMuted">{t('festival.maker.noneYet')}</Text>
      ) : (
        mine.data.map((w) => (
          <Card key={w.windowId} style={{ gap: theme.space[2] }}>
            <Text variant="heading">{language === 'ta' ? w.titleTa || w.title : w.title}</Text>
            <Text color="inkMuted">
              {(language === 'ta' ? w.campaign.nameTa : w.campaign.nameEn) +
                ', ' +
                t('festival.pickupOn', { date: shortDate(w.fulfilmentDate, language) })}
            </Text>
            <Text>
              {t('festival.maker.sold', { sold: w.sold, cap: w.slotCap })},{' '}
              {formatPaise(w.pricePaise)}
            </Text>
            {w.status === 'open' ? (
              <Button
                variant="tonal"
                label={t('festival.maker.close')}
                disabled={close.isPending}
                onPress={() =>
                  Alert.alert(t('festival.maker.closeTitle'), t('festival.maker.closeBody'), [
                    { text: t('custom.keep'), style: 'cancel' },
                    {
                      text: t('festival.maker.close'),
                      style: 'destructive',
                      onPress: () => close.mutate(w.windowId),
                    },
                  ])
                }
              />
            ) : (
              <Tag label={t('festival.maker.closed')} tone="warm" />
            )}
          </Card>
        ))
      )}

      <SectionTitle title={t('festival.maker.openTitle')} />
      <Card style={{ gap: theme.space[3] }}>
        <Text variant="heading">{t('festival.maker.which')}</Text>
        {festivals.isPending ? (
          <LoadingState />
        ) : festivals.isError ? (
          <ErrorState
            message={errorMessage(festivals.error, t)}
            onRetry={() => void festivals.refetch()}
          />
        ) : (festivals.data ?? []).length === 0 ? (
          <Text color="inkMuted">{t('festival.none')}</Text>
        ) : (
          <Chips
            options={(festivals.data ?? []).map((f) => ({
              value: f.id,
              label: language === 'ta' ? f.nameTa : f.nameEn,
            }))}
            value={campaignId}
            onChange={setCampaignId}
          />
        )}
        {/* Without a coming festival there is nothing to open. */}
        {(festivals.data ?? []).length > 0 ? (
          <>
            <Text variant="heading">{t('festival.maker.product')}</Text>
            {live.length === 0 ? (
              <Text color="inkMuted">{t('festival.maker.noProducts')}</Text>
            ) : (
              <Chips
                options={live.map((p) => ({ value: p.id, label: nameOf(p) }))}
                value={productId}
                onChange={(id) => {
                  setProductId(id);
                  setVariantId(null);
                }}
              />
            )}
            {variants.length > 0 ? (
              <Chips
                options={variants.map((v) => ({
                  value: v.id,
                  label: `${v.label ?? t('festival.maker.standard')}, ${formatPaise(v.pricePaise)}`,
                }))}
                value={variantId}
                onChange={setVariantId}
              />
            ) : null}
            <TextField
              label={t('festival.maker.cap')}
              keyboardType="number-pad"
              value={cap}
              onChangeText={setCap}
            />
            <TextField
              label={t('festival.maker.daysAhead')}
              keyboardType="number-pad"
              value={days}
              onChangeText={setDays}
            />
            <Text variant="caption" color="inkMuted">
              {t('festival.maker.payNote')}
            </Text>
            <Button label={t('festival.maker.open')} disabled={open.isPending} onPress={submit} />
          </>
        ) : null}
      </Card>
    </SimplePage>
  );
}
