import type { ReactNode } from 'react';
import { Pressable, type PressableProps, View } from 'react-native';
import { useTheme } from '../ThemeProvider.tsx';
import { Text } from './Text.tsx';

export interface ChipProps extends Omit<PressableProps, 'children'> {
  label: string;
  selected?: boolean;
  /** Optional leading icon; given the chip's text colour by the caller. */
  icon?: ReactNode | ((color: string) => ReactNode);
}

/** Filter or option chip: 40 tall, touchable for 48; selected = dark green with white text. */
export function Chip({ label, selected = false, icon, style, ...rest }: ChipProps) {
  const theme = useTheme();
  const c = theme.colors;
  const fg = selected ? c.onMarigold : c.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={{ top: 4, bottom: 4 }}
      style={(state) => [
        {
          minHeight: 40,
          paddingHorizontal: 14,
          paddingVertical: 6,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[2],
          borderRadius: theme.radius.sm,
          borderWidth: 1,
          borderColor: selected ? c.marigold : c.line,
          backgroundColor: selected ? c.marigold : c.surfaceRaised,
          opacity: state.pressed ? 0.8 : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      {icon ? <View>{typeof icon === 'function' ? icon(fg) : icon}</View> : null}
      <Text variant="label" style={{ color: fg }}>
        {label}
      </Text>
    </Pressable>
  );
}
