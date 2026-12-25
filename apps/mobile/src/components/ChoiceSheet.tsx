import { Button, Text, useTheme } from '@xatu/ui';
import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Sheet, useCloseSheet } from './Sheet';
import { Divider } from './varor';

export interface Choice {
  label: string;
  onPress: () => void;
  selected?: boolean;
}

/**
 * Pick one of several, or leave. Use this instead of Alert whenever there are more than two
 * choices: an Android alert shows three buttons at most (the rest, "Keep the order" included,
 * silently vanish) and its back key does nothing.
 */
export function ChoiceSheet({
  title,
  body,
  choices,
  closeLabel,
  onClose,
}: {
  title: string;
  body?: string;
  choices: Choice[];
  closeLabel: string;
  onClose: () => void;
}) {
  return (
    <Sheet
      testID="choice-sheet"
      title={title}
      body={body}
      onClose={onClose}
      footer={<CloseButton label={closeLabel} />}
    >
      <View>
        {choices.map((c, i) => (
          <View key={c.label}>
            {i > 0 ? <Divider /> : null}
            <ChoiceRow choice={c} />
          </View>
        ))}
      </View>
    </Sheet>
  );
}

function CloseButton({ label }: { label: string }) {
  const close = useCloseSheet();
  return <Button variant="secondary" label={label} onPress={() => close()} />;
}

function ChoiceRow({ choice: c }: { choice: Choice }) {
  const theme = useTheme();
  const close = useCloseSheet();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={c.label}
      accessibilityState={{ selected: !!c.selected }}
      onPress={() => close(c.onPress)}
      style={({ pressed }) => ({
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[2],
        paddingVertical: theme.space[2],
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text weight={c.selected ? 700 : 500} style={{ flex: 1 }}>
        {c.label}
      </Text>
      {c.selected ? <Check size={22} strokeWidth={2.4} color={theme.colors.brand} /> : null}
    </Pressable>
  );
}
