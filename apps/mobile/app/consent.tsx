import { OPTIONAL_CONSENTS, REQUIRED_CONSENTS } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Check, ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { Card, Divider } from '../src/components/varor';
import { logout } from '../src/features/auth/api';
import { decision, useConsents, useDecideConsents } from '../src/features/privacy/api';
import { OptionalRow } from '../src/features/privacy/parts';
import { errorMessage } from '../src/lib/errors';

/**
 * Shown after sign-in until the current terms and privacy policy are accepted (new people,
 * and everyone after a new version). Optional purposes start off (prompt 21).
 */
export default function ConsentScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const consents = useConsents();
  const decide = useDecideConsents();
  const [accepted, setAccepted] = useState(false);
  const [optional, setOptional] = useState<Record<string, boolean>>({});
  // Someone accepting a new version keeps the choices they made before.
  useEffect(() => {
    if (!consents.data) return;
    setOptional(Object.fromEntries(consents.data.map((c) => [c.purpose, c.granted])));
  }, [consents.data]);
  const updated =
    consents.data?.some(
      (c) => REQUIRED_CONSENTS.includes(c.purpose) && c.version !== null && c.needsAction,
    ) ?? false;

  const submit = () =>
    decide.mutate([
      ...REQUIRED_CONSENTS.map((p) => decision(p, true)),
      ...OPTIONAL_CONSENTS.map((p) => decision(p, !!optional[p])),
    ]);

  return (
    <SimplePage
      title={t('v.privacy.consent.title')}
      subtitle={updated ? t('v.privacy.consent.updated') : t('v.privacy.consent.subtitle')}
      footer={
        <View style={{ gap: theme.space[2] }}>
          {decide.error ? (
            <Text color="critical" accessibilityLiveRegion="polite">
              {errorMessage(decide.error, t)}
            </Text>
          ) : null}
          <Button
            label={t('v.privacy.consent.continue')}
            disabled={!accepted}
            loading={decide.isPending}
            onPress={submit}
          />
        </View>
      }
    >
      <Text variant="label" color="inkMuted">
        {t('v.privacy.consent.required')}
      </Text>
      <Card style={{ padding: 0, gap: 0 }}>
        {(['terms', 'privacy'] as const).map((doc, i) => (
          <View key={doc}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${t('v.privacy.consent.read')}: ${t(`v.privacy.consent.${doc}`)}`}
              onPress={() => router.push(`/legal/${doc}` as never)}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: theme.space[4],
                gap: theme.space[2],
              }}
            >
              <Text variant="label" style={{ flex: 1 }}>
                {t(`v.privacy.consent.${doc}`)}
              </Text>
              <Text color="brand">{t('v.privacy.consent.read')}</Text>
              <ChevronRight size={18} color={theme.colors.brand} />
            </Pressable>
          </View>
        ))}
      </Card>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: accepted }}
        onPress={() => setAccepted(!accepted)}
        style={{ minHeight: 48, flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}
      >
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            borderWidth: 2,
            borderColor: theme.colors.brand,
            backgroundColor: accepted ? theme.colors.brand : 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {accepted ? <Check size={18} color={theme.colors.onBrand} /> : null}
        </View>
        <Text style={{ flex: 1 }}>{t('v.privacy.consent.accept')}</Text>
      </Pressable>

      <Text variant="label" color="inkMuted">
        {t('v.privacy.consent.optional')}
      </Text>
      <Card style={{ gap: theme.space[3] }}>
        {OPTIONAL_CONSENTS.map((p, i) => (
          <OptionalRow
            key={p}
            purpose={p}
            divider={i > 0}
            value={!!optional[p]}
            onChange={(v) => setOptional({ ...optional, [p]: v })}
          />
        ))}
      </Card>
      <Button
        variant="secondary"
        size="small"
        label={t('v.privacy.consent.signOut')}
        onPress={() => void logout()}
      />
    </SimplePage>
  );
}
