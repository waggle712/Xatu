import { formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '../../src/components/States';
import { Card, PageTitle, Press, Tag } from '../../src/components/varor';
import { useMyRequests } from '../../src/features/customs/api';
import { useServerFlag } from '../../src/features/flags/api';
import { shortDate } from '../../src/lib/dates';
import { errorMessage } from '../../src/lib/errors';

/** My custom requests and how many quotes each has. */
export default function MyRequests() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('custom_requests');
  const list = useMyRequests(on);
  const newButton = (
    <Button label={t('custom.new.cta')} onPress={() => router.push('/custom/new' as never)} />
  );
  return (
    <Screen>
      <BackButton />
      <PageTitle title={t('custom.mine.title')} subtitle={t('custom.mine.subtitle')} />
      {!on ? (
        <Text color="inkMuted">{t('custom.unavailable')}</Text>
      ) : list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState
          title={t('custom.mine.none')}
          body={t('custom.mine.noneBody')}
          action={newButton}
        />
      ) : (
        <>
          {newButton}
          {list.data.map((r) => (
            <Press
              key={r.id}
              accessibilityRole="link"
              onPress={() => router.push(`/custom/${r.id}` as never)}
            >
              <Card style={{ gap: theme.space[2] }}>
                <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'center' }}>
                  <Tag
                    label={t(`custom.status.${r.status}`)}
                    tone={r.status === 'open' ? 'sage' : 'warm'}
                  />
                  <Text variant="caption" color="inkMuted">
                    {t('custom.quotes', { count: r.quotes.length })}
                  </Text>
                </View>
                <Text numberOfLines={2}>{r.text || t('custom.voiceOnly')}</Text>
                <Text variant="caption" color="inkMuted">
                  {t('custom.budgetLine', {
                    min: formatPaise(r.budgetMinPaise),
                    max: formatPaise(r.budgetMaxPaise),
                    date: shortDate(r.neededBy, i18n.language),
                  })}
                </Text>
              </Card>
            </Press>
          ))}
        </>
      )}
    </Screen>
  );
}
