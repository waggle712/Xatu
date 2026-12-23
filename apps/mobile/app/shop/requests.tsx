import { formatPaise } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '../../src/components/States';
import { Card, PageTitle, Press, Tag } from '../../src/components/varor';
import { useNearbyRequests } from '../../src/features/customs/api';
import { useServerFlag } from '../../src/features/flags/api';
import { shortDate } from '../../src/lib/dates';
import { errorMessage } from '../../src/lib/errors';

/** Requests from buyers near the shop, in its category (prompt 26). */
export default function NearbyRequests() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('custom_requests');
  const list = useNearbyRequests(on);
  return (
    <Screen>
      <BackButton />
      <PageTitle title={t('custom.maker.title')} subtitle={t('custom.maker.subtitle')} />
      {!on ? (
        <Text color="inkMuted">{t('custom.unavailable')}</Text>
      ) : list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title={t('custom.maker.none')} body={t('custom.maker.noneBody')} />
      ) : (
        list.data.map((r) => (
          <Press
            key={r.id}
            accessibilityRole="link"
            onPress={() => router.push(`/shop/request/${r.id}` as never)}
          >
            <Card style={{ gap: theme.space[2] }}>
              <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
                <Tag label={t('custom.maker.km', { count: r.distanceKm })} tone="brand" />
                {r.voiceNoteUrl ? <Tag label={t('custom.maker.voice')} tone="sage" /> : null}
                {r.myQuote ? <Tag label={t('custom.maker.quoted')} tone="warm" /> : null}
              </View>
              <Text numberOfLines={3}>{r.text || t('custom.voiceOnly')}</Text>
              <Text variant="caption" color="inkMuted">
                {t('custom.budgetLine', {
                  min: formatPaise(r.budgetMinPaise),
                  max: formatPaise(r.budgetMaxPaise),
                  date: shortDate(r.neededBy, i18n.language),
                })}
              </Text>
              <Text variant="caption" color="inkMuted">
                {t('custom.quotes', { count: r.quoteCount })}
              </Text>
            </Card>
          </Press>
        ))
      )}
    </Screen>
  );
}
