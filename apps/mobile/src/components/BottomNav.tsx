import { Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  /** The icon reads well filled in; the others only get a heavier line. */
  fills?: boolean;
  /** How many things wait there. */
  badge?: number;
}

/** Bottom navigation: icon and name, with a short line that slides to the open tab. */
export function BottomNav({
  items,
  current,
  onSelect,
}: {
  items: NavItem[];
  current?: string;
  onSelect: (key: string, focused: boolean) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const c = theme.colors;
  const index = items.findIndex((i) => i.key === current);
  const step = width / Math.max(items.length, 1);

  const x = useSharedValue(Math.max(index, 0) * step);
  useEffect(() => {
    if (index < 0) return;
    x.value = reduced
      ? index * step
      : withTiming(index * step, { duration: 200, easing: Easing.out(Easing.cubic) });
  }, [index, step, reduced, x]);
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
        <Animated.View style={[styles.marker, { width: step }, marker]} pointerEvents="none">
          <View style={[styles.line, { backgroundColor: c.brand }]} />
        </Animated.View>
      ) : null}
      {items.map(({ key, label, icon: Icon, fills, badge }) => {
        const focused = key === current;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${label}, ${badge}` : label}
            onPress={() => {
              if (!focused) void Haptics.selectionAsync().catch(() => undefined);
              onSelect(key, focused);
            }}
            style={styles.item}
          >
            <View>
              <Icon
                size={23}
                strokeWidth={focused ? 2.3 : 1.8}
                color={focused ? c.brand : c.inkMuted}
                fill={focused && fills ? c.brand : 'transparent'}
              />
              {badge ? (
                <View style={[styles.badge, { backgroundColor: c.coral }]}>
                  <Text
                    variant="nav"
                    weight={700}
                    color="onCoral"
                    maxFontSizeMultiplier={1}
                    style={{ lineHeight: 16 }}
                  >
                    {badge > 9 ? '9+' : String(badge)}
                  </Text>
                </View>
              ) : null}
            </View>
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
  badge: {
    position: 'absolute',
    top: -5,
    left: 13,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marker: { position: 'absolute', top: -1, left: 0, alignItems: 'center' },
  line: { width: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 },
});
