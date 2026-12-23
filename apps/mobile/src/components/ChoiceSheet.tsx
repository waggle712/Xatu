import { Button, Text, useTheme } from '@xatu/ui';
import { Check } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      testID="choice-sheet"
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        {/* Tapping outside leaves too; the button below is what screen readers use. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={onClose}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(11,18,13,0.45)',
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            maxHeight: '85%',
            backgroundColor: theme.colors.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            paddingHorizontal: theme.space[4],
            paddingTop: theme.space[6],
            paddingBottom: insets.bottom + theme.space[4],
            gap: theme.space[4],
          }}
        >
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: theme.space[2] }}
            alwaysBounceVertical={false}
          >
            <Text variant="title" accessibilityRole="header">
              {title}
            </Text>
            {body ? <Text color="inkMuted">{body}</Text> : null}
            {choices.map((c) => (
              <Pressable
                key={c.label}
                accessibilityRole="button"
                accessibilityLabel={c.label}
                accessibilityState={{ selected: !!c.selected }}
                onPress={() => {
                  onClose();
                  c.onPress();
                }}
                style={({ pressed }) => ({
                  minHeight: 52,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.space[2],
                  paddingHorizontal: theme.space[4],
                  paddingVertical: theme.space[2],
                  borderRadius: theme.radius.md,
                  borderWidth: 1,
                  borderColor: c.selected ? theme.colors.brand : theme.colors.line,
                  backgroundColor: pressed ? theme.colors.sageSoft : theme.colors.surfaceRaised,
                })}
              >
                <Text style={{ flex: 1 }}>{c.label}</Text>
                {c.selected ? <Check size={20} color={theme.colors.brand} /> : null}
              </Pressable>
            ))}
          </ScrollView>
          <Button variant="secondary" label={closeLabel} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
