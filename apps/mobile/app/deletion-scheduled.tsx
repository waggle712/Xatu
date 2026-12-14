import { Button, Text } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SimplePage } from '../src/components/SimplePage';
import { Card } from '../src/components/varor';

/** Shown after an account deletion request, already signed out (prompt 21). */
export default function DeletionScheduledScreen() {
  const { due } = useLocalSearchParams<{ due?: string }>();
  const { t, i18n } = useTranslation();
  const when = due ? new Date(due) : null;
  const date =
    when && !Number.isNaN(when.getTime())
      ? when.toLocaleDateString(i18n.language === 'ta' ? 'ta-IN' : 'en-IN', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'Asia/Kolkata',
        })
      : '';
  return (
    <SimplePage
      title={t('v.privacy.delete.doneTitle')}
      footer={
        <Button label={t('v.privacy.delete.ok')} onPress={() => router.replace('/welcome')} />
      }
    >
      <Card tone="sage">
        <Text accessibilityLiveRegion="polite">{t('v.privacy.delete.done', { date })}</Text>
      </Card>
    </SimplePage>
  );
}
