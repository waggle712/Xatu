import { Button, Text } from '@xatu/ui';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SimplePage } from '../src/components/SimplePage';
import { Card } from '../src/components/varor';
import { clearScheduledDeletion, scheduledDeletion } from '../src/features/privacy/scheduled';

/** Shown after an account deletion request, already signed out (prompt 21). */
export default function DeletionScheduledScreen() {
  // Only right after this phone's own request; opened any other way it goes to the start.
  const [due] = useState(scheduledDeletion);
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
  if (!due) return <Redirect href="/" />;
  return (
    <SimplePage
      title={t('v.privacy.delete.doneTitle')}
      footer={
        <Button
          label={t('v.privacy.delete.ok')}
          onPress={() => {
            clearScheduledDeletion();
            router.replace('/welcome');
          }}
        />
      }
    >
      <Card tone="sage">
        <Text accessibilityLiveRegion="polite">{t('v.privacy.delete.done', { date })}</Text>
      </Card>
    </SimplePage>
  );
}
