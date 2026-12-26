import { APP_NAME } from '@xatu/config/brand';
import { Text, useTheme } from '@xatu/ui';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronDown, ChevronUp, Mail, Scale } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { MenuGroup, MenuRow } from '../src/components/Menu';
import { SimplePage } from '../src/components/SimplePage';
import { Block } from '../src/components/varor';
import { useCheckoutEnabled } from '../src/features/orders/api';
import { SUPPORT_EMAIL } from '../src/lib/config';

const FAQ = ['order', 'pickup', 'pay', 'cancel', 'chat', 'maker'] as const;
/** Before ordering opens: nothing about bags, pickup codes or payment. */
const FAQ_BROWSE = ['orderSoon', 'chat', 'maker'] as const;

/** Help: common questions, safety tips and a way to write to support. */
export default function HelpScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const [open, setOpen] = useState<string | null>(topic === 'safety' ? 'safety' : null);
  const ordering = useCheckoutEnabled();

  return (
    <SimplePage title={t('v.help.title')} flush>
      <Block tone="moss" style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.help.safetyTitle')}</Text>
        <Text>{t(ordering ? 'v.help.safetyBody' : 'v.help.safetyBodySoon')}</Text>
      </Block>
      <MenuGroup title={t('v.help.questions')}>
        {(ordering ? FAQ : FAQ_BROWSE).map((q) => (
          <View key={q}>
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
              <Text weight={open === q ? 700 : 500} style={{ flex: 1 }}>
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
      </MenuGroup>
      <MenuGroup title={t('v.help.contact')}>
        <MenuRow
          icon={Scale}
          label={t('v.trust.grievance.entry')}
          onPress={() => router.push('/grievance' as never)}
        />
        {SUPPORT_EMAIL ? (
          <MenuRow
            icon={Mail}
            label={t('v.help.write')}
            onPress={() =>
              void Linking.openURL(
                `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`${APP_NAME} help`)}`,
              )
            }
          />
        ) : null}
      </MenuGroup>
    </SimplePage>
  );
}
