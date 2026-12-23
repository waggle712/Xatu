import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { EmptyState, ErrorState, LoadingState } from '../../src/components/States';
import { Card, PageTitle, Press, Tag } from '../../src/components/varor';
import { useFestivals } from '../../src/features/festivals/api';
import { shortDate } from '../../src/lib/dates';
import { useServerFlag } from '../../src/features/flags/api';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';

/** Festival calendar: upcoming festivals in the city with makers' pre-orders (prompt 27). */
export default function FestivalCalendar() {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const on = useServerFlag('festival_preorders');
  const list = useFestivals(on);
  return (
    <Screen>
      <BackButton />
      <PageTitle title={t('festival.title')} subtitle={t('festival.subtitle')} />
      {!on ? (
        <Text color="inkMuted">{t('festival.unavailable')}</Text>
      ) : list.isPending ? (
        <LoadingState />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error, t)} onRetry={() => void list.refetch()} />
      ) : list.data.length === 0 ? (
        <EmptyState title={t('festival.none')} body={t('festival.noneBody')} />
      ) : (
        list.data.map((f) => (
          <Press
            key={f.id}
            accessibilityRole="link"
            onPress={() => router.push(`/festivals/${f.slug}` as never)}
          >
            <Card style={{ gap: theme.space[2] }}>
              <Text variant="heading">{language === 'ta' ? f.nameTa : f.nameEn}</Text>
              <Text color="inkMuted">
                {t('festival.dates', {
                  start: shortDate(f.startsOn, language),
                  end: shortDate(f.endsOn, language),
                })}
              </Text>
              <Tag
                label={
                  f.openWindows > 0
                    ? t('festival.makers', { count: f.openWindows })
                    : t('festival.soon')
                }
                tone={f.openWindows > 0 ? 'coral' : 'warm'}
              />
            </Card>
          </Press>
        ))
      )}
    </Screen>
  );
}
