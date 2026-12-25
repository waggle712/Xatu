import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, View } from 'react-native';
import type { ColorToken } from '../tokens.ts';
import { useTheme } from '../ThemeProvider.tsx';
import { Text } from './Text.tsx';

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  label: string;
  /**
   * primary = the one dark-green action per screen; secondary = outlined; tonal = soft moss fill
   * for supporting actions (Reorder, Chat); danger = outlined in red, for deleting and cancelling.
   */
  variant?: 'primary' | 'secondary' | 'tonal' | 'danger';
  /** Leading icon. */
  icon?: ReactNode;
  /** Trailing icon. */
  trailingIcon?: ReactNode;
  loading?: boolean;
  /** Compact height for buttons inside rows and cards. */
  size?: 'regular' | 'small';
}

/** Varor button. 48dp minimum even when small. */
export function Button({
  label,
  variant = 'primary',
  icon,
  trailingIcon,
  loading,
  size = 'regular',
  disabled,
  style,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const c = theme.colors;
  const isDisabled = disabled || loading;
  const look: Record<NonNullable<ButtonProps['variant']>, [string, string, ColorToken]> = {
    primary: [c.marigold, c.marigold, 'onMarigold'],
    secondary: ['transparent', c.brand, 'brand'],
    tonal: [c.sageSoft, c.sageSoft, 'brand'],
    danger: ['transparent', c.critical, 'critical'],
  };
  const [bg, border, fg] = look[variant];
  return (
    <Pressable
      accessibilityRole="button"
      // Always named: without this Android screen readers say only "busy" after the first loading.
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      style={(state) => [
        styles.base,
        {
          minHeight: size === 'small' ? 48 : 54,
          paddingHorizontal: size === 'small' ? 14 : 20,
          borderRadius: theme.radius.md,
          backgroundColor: bg,
          borderColor: border,
          opacity: isDisabled ? 0.45 : state.pressed ? 0.86 : 1,
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={c[fg]} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text
            variant={size === 'small' ? 'label' : 'button'}
            color={fg}
            style={[styles.label, trailingIcon ? { flex: 1 } : null]}
          >
            {label}
          </Text>
          {trailingIcon}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    alignSelf: 'stretch',
  },
  label: { flexShrink: 1, textAlign: 'center' },
});
