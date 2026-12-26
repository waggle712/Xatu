import { useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { type LayoutChangeEvent, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavSpace } from './floatingNav';

/** The page's main action, always in reach above the home bar: Buy, Checkout, Pay, Save. */
export function BottomBar({
  children,
  row = false,
  onLayout,
}: {
  children: ReactNode;
  row?: boolean;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const theme = useTheme();
  const space = useNavSpace();
  const insets = useSafeAreaInsets();
  return (
    <View
      onLayout={onLayout}
      style={{
        flexDirection: row ? 'row' : 'column',
        alignItems: row ? 'center' : undefined,
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
        paddingTop: theme.space[3],
        paddingBottom: space || Math.max(insets.bottom, theme.space[3]),
        backgroundColor: theme.colors.surfaceRaised,
        borderTopWidth: 1,
        borderTopColor: theme.colors.line,
      }}
    >
      {children}
    </View>
  );
}
