import { Chip, Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ErrorState, LoadingState } from '../../components/States';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { useCategories } from './api';

/** "What do you make?": one category, in the app's language. */
export function CategoryChips({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const categories = useCategories();
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="label">{label}</Text>
      {categories.isPending ? (
        <LoadingState lines={1} />
      ) : categories.isError ? (
        <ErrorState
          message={errorMessage(categories.error, t)}
          onRetry={() => void categories.refetch()}
        />
      ) : (
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
          accessibilityRole="radiogroup"
          accessibilityLabel={label}
        >
          {categories.data.map((c) => (
            <Chip
              key={c.id}
              accessibilityRole="radio"
              label={language === 'ta' ? c.nameTa : c.nameEn}
              selected={value === c.id}
              onPress={() => onChange(c.id)}
            />
          ))}
        </View>
      )}
    </View>
  );
}
