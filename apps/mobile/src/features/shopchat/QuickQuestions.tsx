import { Chip, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { ScrollView } from 'react-native';

const QUESTIONS = ['available', 'time', 'pickup', 'delivery'] as const;

/** A buyer's first question, one tap instead of typing. It goes in the box; Send stays theirs. */
export function QuickQuestions({ onPick }: { onPick: (words: string) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -theme.space[4], flexGrow: 0 }}
      contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
    >
      {QUESTIONS.map((q) => {
        const words = t(`shopChat.quick.${q}`);
        return <Chip key={q} label={words} onPress={() => onPick(words)} />;
      })}
    </ScrollView>
  );
}
