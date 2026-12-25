import { Text, useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { RefreshControl, type RefreshControlProps, StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackIcon } from './varor';

/**
 * A page that starts with a photo up to the top edge. The buttons stay in reach while scrolling;
 * once the photo has gone past, a plain header with the page's name appears behind them.
 */
export function PhotoPage({
  photo,
  photoHeight,
  title,
  actions,
  footer,
  pull,
  children,
}: {
  photo: ReactNode;
  photoHeight: number;
  title: string;
  /** Round overlay buttons, right side. */
  actions?: ReactNode;
  footer?: ReactNode;
  pull: Pick<RefreshControlProps, 'refreshing' | 'onRefresh'>;
  children: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    y.value = e.contentOffset.y;
  });
  const from = photoHeight - insets.top - 110;
  const header = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [from, from + 50], [0, 1], 'clamp'),
  }));
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: theme.space[8] }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl {...pull} progressViewOffset={insets.top} />}
      >
        {photo}
        {children}
      </Animated.ScrollView>
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          paddingTop: insets.top + 4,
          paddingHorizontal: theme.space[2],
          paddingBottom: 4,
          flexDirection: 'row',
          alignItems: 'center',
        }}
      >
        <Animated.View
          pointerEvents="none"
          // The page's own heading is what screen readers get.
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            StyleSheet.absoluteFill,
            {
              justifyContent: 'flex-end',
              paddingHorizontal: 60,
              backgroundColor: theme.colors.surfaceRaised,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.line,
            },
            header,
          ]}
        >
          <View style={{ height: 56, justifyContent: 'center', marginRight: actions ? 100 : 0 }}>
            <Text variant="heading" numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {title}
            </Text>
          </View>
        </Animated.View>
        <BackIcon overlay />
        <View style={{ flex: 1 }} pointerEvents="none" />
        {actions}
      </View>
      {footer}
    </View>
  );
}
