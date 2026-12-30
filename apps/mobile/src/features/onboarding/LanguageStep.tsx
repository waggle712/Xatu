import { Button, Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VarorLogo } from '../../components/varor';
import { useSession } from '../../store/session';
import { LanguageChoice } from './LanguageChoice';

/** The very first question on a new phone. */
export function LanguageStep({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const choose = useSession((s) => s.chooseLanguage);
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          // The logo stays at the top; the question and its two answers sit near the thumb.
          justifyContent: 'space-between',
          padding: theme.space[4],
          gap: theme.space[6],
        }}
        alwaysBounceVertical={false}
      >
        <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center' }}>
          <VarorLogo height={168} />
        </View>
        <View style={{ gap: theme.space[5] }}>
          <View style={{ gap: theme.space[1] }}>
            <Text variant="display" accessibilityRole="header">
              {t('v.languageStep.title')}
            </Text>
            <Text color="inkMuted">{t('v.languageStep.body')}</Text>
          </View>
          <LanguageChoice />
        </View>
      </ScrollView>
      <View style={{ padding: theme.space[4] }}>
        <Button
          label={t('v.languageStep.continue')}
          onPress={() => {
            // Continuing without a tap keeps the language shown: save that as the choice.
            void choose(language);
            onDone();
          }}
        />
      </View>
    </SafeAreaView>
  );
}
