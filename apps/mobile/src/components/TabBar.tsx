import { APP_NAME } from '@xatu/config/brand';
import { Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import type { BottomTabBarProps } from 'expo-router/tabs';
import {
  Clapperboard,
  Compass,
  Heart,
  Home,
  type LucideIcon,
  Store,
  User,
} from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useServerFlag } from '../features/flags/api';

/** The visible tabs, in order. Only these routes live in the tab bar. Reels shows when its flag is on. */
export const VISIBLE_TABS = ['home', 'discover', 'reels', 'create', 'wishlist', 'profile'] as const;

const ICONS: Record<string, LucideIcon> = {
  home: Home,
  discover: Compass,
  reels: Clapperboard,
  wishlist: Heart,
  profile: User,
};

/** Home, Discover, Reels (when open), Sell (raised green circle), Wishlist, Profile. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const c = theme.colors;
  const reels = useServerFlag('reels');
  const routes = state.routes.filter(
    (r) => (VISIBLE_TABS as readonly string[]).includes(r.name) && (r.name !== 'reels' || reels),
  );
  const focusedName = state.routes[state.index]?.name;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: c.surfaceRaised,
          borderTopColor: c.line,
          paddingBottom: insets.bottom,
          height: 68 + insets.bottom,
          ...theme.shadowCard,
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: theme.scheme === 'dark' ? 0 : 0.06,
        },
      ]}
      accessibilityRole="tablist"
    >
      {routes.map((route) => {
        const focused = route.name === focusedName;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) {
            void Haptics.selectionAsync().catch(() => undefined);
            navigateToTab(route.key);
          }
        };
        const label = t(`tabs.${route.name}`, { app: APP_NAME });

        if (route.name === 'create') {
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              onPress={onPress}
              style={styles.item}
            >
              <View
                style={[
                  styles.sell,
                  {
                    backgroundColor: c.marigold,
                    borderColor: c.surfaceRaised,
                    ...theme.shadowCard,
                    shadowOpacity: 0.25,
                  },
                ]}
              >
                <Store size={26} strokeWidth={1.9} color={c.onMarigold} />
              </View>
              <Text
                variant="caption"
                maxFontSizeMultiplier={1.2}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={{
                  color: focused ? c.brand : c.ink,
                  fontFamily: 'HindMadurai_600SemiBold',
                  marginTop: 2,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        }

        return (
          <TabItem
            key={route.key}
            name={route.name}
            label={label}
            focused={focused}
            onPress={onPress}
          />
        );
      })}
    </View>
  );
}

function TabItem({
  name,
  label,
  focused,
  onPress,
}: {
  name: string;
  label: string;
  focused: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const reduced = useReducedMotion();
  const Icon = ICONS[name] ?? Home;
  const on = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    on.value = reduced
      ? focused
        ? 1
        : 0
      : withSpring(focused ? 1 : 0, { damping: 15, stiffness: 220 });
  }, [focused, on, reduced]);
  const bubble = useAnimatedStyle(() => ({
    opacity: on.value,
    transform: [{ scale: 0.6 + on.value * 0.4 }],
  }));
  const color = focused ? c.onMarigold : c.ink;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.item}
    >
      <View style={styles.iconWrap}>
        <Animated.View
          style={[StyleSheet.absoluteFill, styles.bubble, { backgroundColor: c.marigold }, bubble]}
        />
        <Icon size={20} strokeWidth={focused ? 2.2 : 1.8} color={color} />
      </View>
      <Text
        variant="caption"
        maxFontSizeMultiplier={1.2}
        style={{
          color: focused ? c.brand : c.inkMuted,
          fontFamily: focused ? 'HindMadurai_600SemiBold' : 'HindMadurai_500Medium',
        }}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minHeight: 56 },
  iconWrap: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  bubble: { borderRadius: 18 },
  sell: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -26,
  },
});
