import { Text, useTheme } from '@xatu/ui';
import { Check } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

/**
 * One choice in a list on a white band: what it is, what it means, and a clear mark on the
 * chosen one. `role="switch"` for a single yes/no row.
 */
export function OptionRow({
  title,
  body,
  value,
  icon,
  selected,
  role = 'radio',
  accessibilityLabel,
  onPress,
}: {
  title: string;
  body?: string;
  /** Short fact on the right, such as a price. */
  value?: string;
  icon?: ReactNode;
  selected: boolean;
  role?: 'radio' | 'switch';
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  // Very large text needs the whole width: the price goes under the words, the picture goes.
  const large = useWindowDimensions().fontScale >= 1.4;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'switch' ? { checked: selected } : { selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        borderWidth: selected ? 2 : 1,
        // Keeps the text still when the border gets thicker.
        margin: selected ? 0 : 1,
        borderColor: selected ? c.brand : c.line,
        backgroundColor: selected ? c.blush : c.surfaceRaised,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {large ? null : icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">{title}</Text>
        {body ? (
          <Text variant="caption" color="inkMuted">
            {body}
          </Text>
        ) : null}
        {large && value ? <Text variant="label">{value}</Text> : null}
      </View>
      {value && !large ? <Text variant="label">{value}</Text> : null}
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: role === 'switch' ? 6 : 12,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: selected ? 0 : 2,
          borderColor: c.taupe,
          backgroundColor: selected ? c.marigold : 'transparent',
        }}
      >
        {selected ? <Check size={16} strokeWidth={3} color={c.onMarigold} /> : null}
      </View>
    </Pressable>
  );
}
