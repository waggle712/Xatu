import { APP_NAME } from '@xatu/config/brand';
import { Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import {
  Clapperboard,
  Heart,
  House,
  type LucideIcon,
  Package,
  Search,
  UserRound,
} from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useServerFlag } from '../features/flags/api';

/**
 * Five places at most. While reels are open they take the third place and the wishlist is reached
 * from the heart at the top of Home and from Profile.
 */
export const visibleTabs = (reels: boolean) =>
  ['home', 'discover', reels ? 'reels' : 'wishlist', 'orders', 'profile'] as const;

const ICONS: Record<string, LucideIcon> = {
  home: House,
  discover: Search,
  reels: Clapperboard,
  wishlist: Heart,
  orders: Package,
  profile: UserRound,
};
/** Icons that read well filled in; the others only get a heavier line. */
const FILLS = new Set(['home', 'wishlist', 'profile']);

/** Bottom navigation: icon and name, with a short line that slides to the open tab. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const c = theme.colors;
  const reels = useServerFlag('reels');
  const routes = visibleTabs(reels).flatMap((name) => state.routes.filter((r) => r.name === name));
  const focusedName = state.routes[state.index]?.name;
  const index = routes.findIndex((r) => r.name === focusedName);
  const item = width / Math.max(routes.length, 1);

  const x = useSharedValue(Math.max(index, 0) * item);
  useEffect(() => {
    if (index < 0) return;
    x.value = reduced
      ? index * item
      : withTiming(index * item, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [index, item, reduced, x]);
  const marker = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: c.surfaceRaised, borderTopColor: c.line, paddingBottom: insets.bottom },
      ]}
      accessibilityRole="tablist"
    >
      {index >= 0 ? (
        <Animated.View style={[styles.marker, { width: item }, marker]} pointerEvents="none">
          <View style={[styles.line, { backgroundColor: c.brand }]} />
        </Animated.View>
      ) : null}
      {routes.map((route) => {
        const focused = route.name === focusedName;
        const Icon = ICONS[route.name] ?? House;
        const label = t(`tabs.${route.name}`, { app: APP_NAME });
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={() => {
              const event = emitter.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                void Haptics.selectionAsync().catch(() => undefined);
                navigateToTab(route.key);
              }
            }}
            style={styles.item}
          >
            <Icon
              size={23}
              strokeWidth={focused ? 2.3 : 1.8}
              color={focused ? c.brand : c.inkMuted}
              fill={focused && FILLS.has(route.name) ? c.brand : 'transparent'}
            />
            <Text
              variant="nav"
              weight={focused ? 700 : 500}
              color={focused ? 'brand' : 'inkMuted'}
              maxFontSizeMultiplier={1.2}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1 },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 58,
    paddingHorizontal: 2,
  },
  marker: { position: 'absolute', top: -1, left: 0, alignItems: 'center' },
  line: { width: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
});
