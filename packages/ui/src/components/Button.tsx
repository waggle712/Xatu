import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, View } from 'react-native';
import { useTheme } from '../ThemeProvider.tsx';
import { Text } from './Text.tsx';

export interface ButtonProps extends Omit<PressableProps, 'children'> {
  label: string;
  /**
   * primary = the one forest-green action per screen; secondary = outlined;
   * tonal = soft sage fill for supporting actions (Reorder, Chat).
   */
  variant?: 'primary' | 'secondary' | 'tonal';
  /** Leading icon. */
  icon?: ReactNode;
  /** Trailing icon (usually an arrow on "continue" actions). */
  trailingIcon?: ReactNode;
  loading?: boolean;
  /** Compact height for buttons inside cards. */
  size?: 'regular' | 'small';
}

/** Varor pill button. 48dp minimum even when small. */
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
  const bg = variant === 'primary' ? c.marigold : variant === 'tonal' ? c.sageSoft : 'transparent';
  const border = variant === 'secondary' ? c.brand : bg;
  const fg = variant === 'primary' ? 'onMarigold' : 'brand';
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
          minHeight: size === 'small' ? 48 : 56,
          borderRadius: theme.radius.pill,
          backgroundColor: bg,
          borderColor: border,
          opacity: isDisabled ? 0.5 : 1,
          transform: [{ scale: state.pressed && !isDisabled ? 0.98 : 1 }],
        },
        typeof style === 'function' ? style(state) : style,
      ]}
      {...rest}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? c.onMarigold : c.brand} />
      ) : (
        <View style={styles.row}>
          {icon}
          <Text
            variant={size === 'small' ? 'label' : 'heading'}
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
  base: {
    paddingHorizontal: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 8,
    alignSelf: 'stretch',
  },
  label: { flexShrink: 1, textAlign: 'center' },
});
