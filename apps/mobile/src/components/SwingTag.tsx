import { useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';

/**
 * A paper swing tag, like the one tied to a handmade thing: rounded where the string goes, with
 * its punched hole. It always says who or what something is, and it is used for nothing else.
 */
export function SwingTag({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <View
      style={[
        {
          minHeight: 84,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          paddingVertical: theme.space[3],
          paddingRight: theme.space[4],
          paddingLeft: theme.space[3],
          backgroundColor: c.surfaceRaised,
          borderRadius: theme.radius.sm,
          borderTopLeftRadius: 26,
          borderBottomLeftRadius: 26,
          borderWidth: theme.scheme === 'dark' ? 1 : 0,
          borderColor: c.line,
          ...theme.shadowCard,
          shadowOpacity: theme.scheme === 'dark' ? 0 : 0.12,
        },
        style,
      ]}
    >
      <View
        style={{
          width: 14,
          height: 14,
          borderRadius: 7,
          borderWidth: 2.5,
          borderColor: c.coral,
          backgroundColor: c.surface,
        }}
      />
      {children}
    </View>
  );
}
