import type { MyShop } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { ArrowRight, Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Band } from '../../components/varor';
import { useFeatureFlag } from '../../lib/analytics';
import { useMyProducts } from '../catalog/api';
import { startNewProduct } from '../catalog/ProductLists';
import { useKyc } from '../trust/api';
import { type SetupStep, setupSteps } from './setup';

const PAGE: Record<Exclude<SetupStep, 'product'>, string> = {
  details: '/shop/details',
  location: '/shop/location',
  hours: '/shop/hours',
  kyc: '/shop/kyc',
};

/** The steps of this shop, as far as the phone knows them. */
export function useSetupSteps(shop: MyShop) {
  const catalog = useFeatureFlag('catalog');
  const kyc = useKyc();
  const products = useMyProducts(false, catalog);
  return {
    steps: setupSteps(shop, kyc.data?.status, products.data, catalog),
    products: products.data ?? [],
  };
}

/** Before the shop opens: the steps, then a look at the shop and the button that sends it. */
export function SetupList({ shop }: { shop: MyShop }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const { steps, products } = useSetupSteps(shop);
  const missing = shop.missingForSubmit;
  const done = steps.filter((s) => s.done).length;
  const ready = done === steps.length;
  const open = (step: SetupStep) => {
    if (step !== 'product') return router.push(PAGE[step] as never);
    // One they started is finished, not joined by an empty second one.
    const started = products[0];
    if (started) return router.push(`/shop/product/${started.id}` as never);
    startNewProduct();
  };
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
              key={s.key}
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
        {steps.map((s) => {
          const label = t(`v.maker.step.${s.key}`);
          return (
            <Pressable
              key={s.key}
              accessibilityRole="button"
              accessibilityLabel={`${label}, ${t(s.done ? 'v.maker.stepDone' : 'v.maker.stepLeft')}`}
              onPress={() => open(s.key)}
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
                {label}
              </Text>
              <ArrowRight size={20} color={s.done ? c.inkMuted : c.brand} />
            </Pressable>
          );
        })}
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
      <View style={{ padding: theme.space[4], paddingBottom: 0 }}>
        <Button
          label={t(ready && shop.status === 'draft' ? 'v.maker.lookAndSend' : 'v.maker.look')}
          {...(!(ready && shop.status === 'draft') && { variant: 'secondary' as const })}
          onPress={() => router.push('/shop/preview' as never)}
        />
      </View>
    </Band>
  );
}
