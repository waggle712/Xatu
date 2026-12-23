import { formatPaise, type PreorderCard } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '../../src/components/States';
import { Card, PageTitle, Tag } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { useFestival } from '../../src/features/festivals/api';
import { shortDate } from '../../src/lib/dates';
import { otherSellerOf, useCheckoutEnabled, useSetCartItem } from '../../src/features/orders/api';
import { ApiRequestError } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';

/** One festival: makers' pre-orders, paid in full now, picked up on the maker's day. */
export default function FestivalScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const language = useSession((s) => s.language);
  const festival = useFestival(slug);
  const checkout = useCheckoutEnabled();
  const setItem = useSetCartItem();

  function preorder(p: PreorderCard, replaceCart = false) {
    setItem.mutate(
      { variantId: p.variantId, quantity: 1, replaceCart },
      {
        onSuccess: () => router.push('/bag' as never),
        onError: (err) => {
          const mixed = err instanceof ApiRequestError && err.code === 'cart_preorder_mixed';
          const other = otherSellerOf(err);
          if (mixed || other) {
            Alert.alert(
              t('festival.newBagTitle'),
              mixed
                ? t('festival.newBagBody')
                : t('bag.otherMakerBody', { name: other!.businessName }),
              [
                { text: t('bag.keepBag'), style: 'cancel' },
                { text: t('bag.startNew'), style: 'destructive', onPress: () => preorder(p, true) },
              ],
            );
          } else {
            Alert.alert(t('bag.addFailed'), errorMessage(err, t));
          }
        },
      },
    );
  }

  if (festival.isPending) {
    return (
      <Screen>
        <BackButton />
        <LoadingState />
      </Screen>
    );
  }
  if (festival.isError) {
    return (
      <Screen>
        <BackButton />
        <ErrorState
          message={errorMessage(festival.error, t)}
          onRetry={() => void festival.refetch()}
        />
      </Screen>
    );
  }
  const f = festival.data;
  return (
    <Screen>
      <BackButton />
      <PageTitle
        title={language === 'ta' ? f.nameTa : f.nameEn}
        subtitle={t('festival.dates', {
          start: shortDate(f.startsOn, language),
          end: shortDate(f.endsOn, language),
        })}
      />
      <Text color="inkMuted">{t('festival.howItWorks')}</Text>
      {f.preorders.length === 0 ? (
        <EmptyState title={t('festival.noPreorders')} body={t('festival.noPreordersBody')} />
      ) : (
        f.preorders.map((p) => {
          const title = language === 'ta' ? p.titleTa || p.title : p.title;
          const full = p.slotsLeft === 0;
          return (
            <Card key={p.windowId} style={{ gap: theme.space[2] }}>
              <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
                {p.photo ? (
                  <View style={{ width: 88 }}>
                    <XImage
                      image={p.photo}
                      aspectRatio={1}
                      accessibilityLabel={title}
                      borderRadius={theme.radius.md}
                    />
                  </View>
                ) : null}
                <View style={{ flex: 1, gap: theme.space[1] }}>
                  <Text variant="heading">{title}</Text>
                  <Text color="inkMuted">{p.shop.businessName}</Text>
                  <Text>{formatPaise(p.pricePaise)}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
                <Tag
                  label={t('festival.pickupOn', { date: shortDate(p.fulfilmentDate, language) })}
                  tone="sage"
                />
                <Tag
                  label={full ? t('festival.full') : t('festival.left', { count: p.slotsLeft })}
                  tone={full ? 'warm' : 'coral'}
                />
              </View>
              <Button
                label={t('festival.preorder')}
                disabled={!checkout || full || setItem.isPending}
                onPress={() => preorder(p)}
              />
            </Card>
          );
        })
      )}
    </Screen>
  );
}
