import { formatPaise, type QuoteView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Image, View } from 'react-native';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { ErrorState, LoadingState } from '../../src/components/States';
import { Card, PageTitle, Tag } from '../../src/components/varor';
import {
  newKey,
  useAcceptQuote,
  useCancelRequest,
  useRequest,
} from '../../src/features/customs/api';
import { shortDate } from '../../src/lib/dates';
import { errorMessage } from '../../src/lib/errors';

/** One request: its quotes (cheapest first); accepting one goes to checkout. */
export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const request = useRequest(id);
  const accept = useAcceptQuote(id);
  const cancel = useCancelRequest(id);
  const [key] = useState(newKey);

  if (request.isPending) {
    return (
      <Screen>
        <BackButton />
        <LoadingState />
      </Screen>
    );
  }
  if (request.isError) {
    return (
      <Screen>
        <BackButton />
        <ErrorState
          message={errorMessage(request.error, t)}
          onRetry={() => void request.refetch()}
        />
      </Screen>
    );
  }
  const r = request.data;
  const open = r.status === 'open';

  const choose = (q: QuoteView) =>
    Alert.alert(
      t('custom.accept.title', { shop: q.shop.businessName }),
      t('custom.accept.body', { price: formatPaise(q.pricePaise), date: q.readyBy }),
      [
        { text: t('custom.notNow'), style: 'cancel' },
        {
          text: t('custom.accept.cta'),
          onPress: () =>
            accept.mutate(
              { quoteId: q.id, key },
              {
                onSuccess: () => router.push('/checkout'),
                onError: (err) => Alert.alert(t('custom.accept.failed'), errorMessage(err, t)),
              },
            ),
        },
      ],
    );

  return (
    <Screen>
      <BackButton />
      <PageTitle
        title={t('custom.detail.title')}
        trailing={<Tag label={t(`custom.status.${r.status}`)} tone={open ? 'sage' : 'warm'} />}
      />
      <Card style={{ gap: theme.space[2] }}>
        <Text>{r.text || t('custom.voiceOnly')}</Text>
        {r.photo ? (
          <Image
            source={{ uri: r.photo.url }}
            accessibilityLabel={t('custom.new.photo')}
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: theme.radius.lg }}
          />
        ) : null}
        <Text variant="caption" color="inkMuted">
          {t('custom.budgetLine', {
            min: formatPaise(r.budgetMinPaise),
            max: formatPaise(r.budgetMaxPaise),
            date: shortDate(r.neededBy, i18n.language),
          })}
        </Text>
        {open ? (
          <Text variant="caption" color="inkMuted">
            {t('custom.detail.closes', {
              time: new Date(r.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
            })}
          </Text>
        ) : null}
      </Card>

      {r.orderId ? (
        <Button
          label={t('custom.detail.viewOrder')}
          onPress={() => router.push(`/order/${r.orderId}` as never)}
        />
      ) : null}

      <Text variant="heading">{t('custom.quotes', { count: r.quotes.length })}</Text>
      {r.quotes.length === 0 ? (
        <Text color="inkMuted">
          {open ? t('custom.detail.waiting') : t('custom.detail.noQuotes')}
        </Text>
      ) : (
        r.quotes.map((q) => (
          <Card key={q.id} style={{ gap: theme.space[2] }}>
            <View
              style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[2] }}
            >
              <View style={{ flex: 1 }}>
                <Text variant="label">{q.shop.businessName}</Text>
                {q.shop.areaName ? (
                  <Text variant="caption" color="inkMuted">
                    {q.shop.areaName}
                  </Text>
                ) : null}
              </View>
              <Text variant="heading">{formatPaise(q.pricePaise)}</Text>
            </View>
            <Text variant="caption" color="inkMuted">
              {t('custom.readyBy', { date: q.readyBy })}
            </Text>
            {q.note ? <Text>{q.note}</Text> : null}
            {q.status !== 'sent' ? (
              <Tag label={t(`custom.quoteStatus.${q.status}`)} tone="warm" />
            ) : open ? (
              <Button
                label={t('custom.accept.cta')}
                loading={accept.isPending}
                onPress={() => choose(q)}
              />
            ) : null}
          </Card>
        ))
      )}
      {r.status === 'accepted' && !r.orderId ? (
        <Button label={t('custom.detail.toCheckout')} onPress={() => router.push('/checkout')} />
      ) : null}
      {open ? (
        <Button
          variant="tonal"
          label={t('custom.detail.cancel')}
          loading={cancel.isPending}
          onPress={() =>
            Alert.alert(t('custom.detail.cancelTitle'), t('custom.detail.cancelBody'), [
              { text: t('custom.keep'), style: 'cancel' },
              {
                text: t('custom.detail.cancel'),
                style: 'destructive',
                onPress: () => cancel.mutate(),
              },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
