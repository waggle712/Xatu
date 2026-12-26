import { formatPaise, type QuoteView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Image, View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { ErrorState, LoadingState } from '../../src/components/States';
import { Card, Tag } from '../../src/components/varor';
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
      <SimplePage title={t('custom.detail.title')}>
        <LoadingState />
      </SimplePage>
    );
  }
  if (request.isError) {
    return (
      <SimplePage title={t('custom.detail.title')}>
        <ErrorState
          message={errorMessage(request.error, t)}
          onRetry={() => void request.refetch()}
        />
      </SimplePage>
    );
  }
  const r = request.data;
  const open = r.status === 'open';

  const choose = (q: QuoteView) =>
    Alert.alert(
      t('custom.accept.title', { shop: q.shop.businessName }),
      t('custom.accept.body', {
        price: formatPaise(q.pricePaise),
        date: shortDate(q.readyBy, i18n.language),
      }),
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
    <SimplePage
      title={t('custom.detail.title')}
      right={<Tag label={t(`custom.status.${r.status}`)} tone={open ? 'sage' : 'warm'} />}
    >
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
              time: new Date(r.expiresAt).toLocaleString(
                i18n.language === 'ta' ? 'ta-IN' : 'en-IN',
                {
                  timeZone: 'Asia/Kolkata',
                  day: 'numeric',
                  month: 'short',
                  hour: 'numeric',
                  minute: '2-digit',
                },
              ),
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

      <Text variant="title" accessibilityRole="header">
        {t('custom.quotes', { count: r.quotes.length })}
      </Text>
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
                <Text variant="heading">{q.shop.businessName}</Text>
                {q.shop.areaName ? (
                  <Text variant="caption" color="inkMuted">
                    {q.shop.areaName}
                  </Text>
                ) : null}
              </View>
              <Text variant="heading">{formatPaise(q.pricePaise)}</Text>
            </View>
            <Text variant="caption" color="inkMuted">
              {t('custom.readyBy', { date: shortDate(q.readyBy, i18n.language) })}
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
    </SimplePage>
  );
}
