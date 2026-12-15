import { APP_NAME } from '@xatu/config/brand';
import { OPTIONAL_CONSENTS } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Download, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Share, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { ErrorState, LoadingState } from '../src/components/States';
import { toast } from '../src/components/Toast';
import { Card } from '../src/components/varor';
import {
  decision,
  downloadMyData,
  useConsents,
  useDecideConsents,
} from '../src/features/privacy/api';
import { OptionalRow } from '../src/features/privacy/parts';
import { errorMessage } from '../src/lib/errors';

/** Optional consents, data download and account deletion (prompt 21). */
export default function PrivacyChoicesScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const consents = useConsents();
  const decide = useDecideConsents();
  const [downloading, setDownloading] = useState(false);
  const granted = (p: string) => consents.data?.find((c) => c.purpose === p)?.granted ?? false;
  const accepted = consents.data?.find((c) => c.purpose === 'privacy');

  const download = async () => {
    setDownloading(true);
    try {
      const json = await downloadMyData();
      await Share.share({ title: t('v.privacy.choices.downloadTitle'), message: json });
    } catch (err) {
      toast(errorMessage(err, t));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <SimplePage title={t('v.privacy.choices.title')} subtitle={t('v.privacy.choices.subtitle')}>
      {consents.isPending ? (
        <LoadingState lines={3} />
      ) : consents.error ? (
        <ErrorState
          message={errorMessage(consents.error, t)}
          onRetry={() => void consents.refetch()}
        />
      ) : (
        <Card style={{ gap: theme.space[3] }}>
          {OPTIONAL_CONSENTS.map((p, i) => (
            <OptionalRow
              key={p}
              purpose={p}
              divider={i > 0}
              value={granted(p)}
              onChange={(v) => decide.mutate([decision(p, v)])}
            />
          ))}
          {decide.error ? (
            <Text color="critical" accessibilityLiveRegion="polite">
              {errorMessage(decide.error, t)}
            </Text>
          ) : null}
          {accepted?.decidedAt ? (
            <Text variant="caption" color="inkMuted">
              {t('v.privacy.consent.privacy')} ·{' '}
              {t('v.privacy.choices.acceptedOn', {
                date: new Date(accepted.decidedAt).toLocaleDateString(
                  i18n.language === 'ta' ? 'ta-IN' : 'en-IN',
                  {
                    timeZone: 'Asia/Kolkata',
                  },
                ),
              })}
            </Text>
          ) : null}
        </Card>
      )}

      <Card style={{ gap: theme.space[2] }}>
        <Text variant="heading">{t('v.privacy.choices.download')}</Text>
        <Text color="inkMuted">{t('v.privacy.choices.downloadBody', { app: APP_NAME })}</Text>
        <Button
          variant="tonal"
          size="small"
          icon={<Download size={16} color={theme.colors.brand} />}
          label={t('v.privacy.choices.download')}
          loading={downloading}
          onPress={() => void download()}
        />
      </Card>

      <View style={{ gap: theme.space[2] }}>
        <Button
          variant="secondary"
          icon={<Trash2 size={16} color={theme.colors.brand} />}
          label={t('v.privacy.choices.delete')}
          accessibilityHint={t('v.privacy.choices.deleteBody')}
          onPress={() => router.push('/delete-account' as never)}
        />
      </View>
    </SimplePage>
  );
}
