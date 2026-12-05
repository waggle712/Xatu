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

/** Filter chip: pill with a hairline; selected = forest-green fill with cream text. */
export function Chip({ label, selected = false, icon, style, ...rest }: ChipProps) {
  const theme = useTheme();
  const fg = selected ? theme.colors.onMarigold : theme.colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={(state) => [
        {
          minHeight: 48,
          paddingHorizontal: theme.space[4],
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[2],
          borderRadius: theme.radius.pill,
          borderWidth: 1,
          borderColor: selected ? theme.colors.marigold : theme.colors.line,
          backgroundColor: selected ? theme.colors.marigold : theme.colors.surfaceRaised,
          transform: [{ scale: state.pressed ? 0.97 : 1 }],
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
