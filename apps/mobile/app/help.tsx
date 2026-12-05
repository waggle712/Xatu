import { APP_NAME } from '@xatu/config/brand';
import { Button, Text, useTheme } from '@xatu/ui';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, Mail, Scale, ShieldCheck } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { Card, Divider, IconBubble } from '../src/components/varor';

const FAQ = ['order', 'pickup', 'pay', 'cancel', 'chat', 'maker'] as const;

/** Help: common questions, safety tips and a way to write to support. */
export default function HelpScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const [open, setOpen] = useState<string | null>(topic === 'safety' ? 'safety' : 'order');

  return (
    <SimplePage title={t('v.help.title')} subtitle={t('v.help.subtitle', { app: APP_NAME })}>
      <Card tone="sage" style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}>
        <IconBubble tone="warm">
          <ShieldCheck size={22} color={theme.colors.brand} />
        </IconBubble>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading">{t('v.help.safetyTitle')}</Text>
          <Text variant="caption" color="inkMuted">
            {t('v.help.safetyBody')}
          </Text>
        </View>
      </Card>
      <Card style={{ padding: 0, gap: 0 }}>
        {FAQ.map((q, i) => (
          <View key={q}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open === q }}
              onPress={() => setOpen(open === q ? null : q)}
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[2],
                paddingHorizontal: theme.space[4],
              }}
            >
              <Text variant="label" style={{ flex: 1 }}>
                {t(`v.help.q.${q}`)}
              </Text>
              {open === q ? (
                <ChevronUp size={20} color={theme.colors.ink} />
              ) : (
                <ChevronDown size={20} color={theme.colors.inkMuted} />
              )}
            </Pressable>
            {open === q ? (
              <Text
                color="inkMuted"
                style={{ paddingHorizontal: theme.space[4], paddingBottom: theme.space[4] }}
              >
                {t(`v.help.a.${q}`)}
              </Text>
            ) : null}
          </View>
        ))}
      </Card>
      <Button
        variant="secondary"
        label={t('v.trust.grievance.entry')}
        icon={<Scale size={20} color={theme.colors.brand} />}
        onPress={() => router.push('/grievance' as never)}
      />
      <Button
        variant="secondary"
        label={t('v.help.write')}
        icon={<Mail size={20} color={theme.colors.brand} />}
        onPress={() =>
          void Linking.openURL(
            `mailto:support@varor.in?subject=${encodeURIComponent(`${APP_NAME} help`)}`,
          )
        }
      />
    </SimplePage>
  );
}
