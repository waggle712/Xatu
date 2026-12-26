import { buildTheme, Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NAV_HEIGHT, NAV_HEIGHT_SMALL, NAV_SPRING, navBottom, useFloatingNav } from './floatingNav';
import { Glass } from './Glass';

export interface NavItem {
  key: string;
  label: string;
  icon: LucideIcon;
  /** The icon reads well filled in; the others only get a heavier line. */
  fills?: boolean;
  /** How many things wait there. */
  badge?: number;
}

/** Between the glass and the mark behind the open place. */
const PAD = 5;
const MAX_WIDTH = 460;
/** The mark keeps up with the finger without jumping when it is first picked up. */
const FOLLOW = { stiffness: 900, damping: 60, mass: 0.8 };
const DARK = buildTheme('dark');

/** The place under a finger at `x`, as a number from 0 to the last place, with fractions. */
export function placeAt(x: number, width: number, count: number): number {
  'worklet';
  const step = (width - PAD * 2) / count;
  return Math.min(Math.max((x - PAD) / step - 0.5, 0), count - 1);
}

/**
 * The bottom menu: a pill of glass that floats over the page. Tap a place, or slide a finger along
 * the menu: the mark goes with it and the page opens on letting go.
 */
export function BottomNav({
  items,
  current,
  onSelect,
  onDark = false,
}: {
  items: NavItem[];
  current?: string;
  onSelect: (key: string, focused: boolean) => void;
  /** Over a video: dark glass in both themes. */
  onDark?: boolean;
}) {
  const own = useTheme();
  const theme = onDark ? DARK : own;
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const nav = useFloatingNav();
  const count = items.length;
  const index = items.findIndex((i) => i.key === current);

  const full = Math.min(width - 24, MAX_WIDTH);
  // Never narrower than a finger needs for each place.
  const narrow = Math.max(full * 0.78, count * 48 + PAD * 2);
  // Set by hand: in a box of a fixed height Android shrinks scaled text until it can't be read.
  const textScale = Math.min(fontScale, 1.2);
  const labelHeight = Math.ceil(18 * textScale);

  const open = useSharedValue(0);
  const small = nav?.small ?? open;
  const setSmall = nav?.setSmall;
  /** Where the mark is, in places. */
  const at = useSharedValue(Math.max(index, 0));
  /** 1 while a finger holds the mark. */
  const held = useSharedValue(0);
  const over = useSharedValue(Math.max(index, 0));

  useEffect(() => {
    setSmall?.(false);
    if (index < 0) return;
    at.value = reduced ? index : withSpring(index, NAV_SPRING);
  }, [at, index, reduced, setSmall]);

  const slide = useMemo(() => {
    const tick = () => void Haptics.selectionAsync().catch(() => undefined);
    const pickUp = () => {
      setSmall?.(false);
      tick();
    };
    const drop = (place: number) => {
      const item = items[place];
      if (item && place !== index) onSelect(item.key, false);
    };
    return Gesture.Pan()
      .withTestId('nav-slide')
      .activeOffsetX([-6, 6])
      .shouldCancelWhenOutside(false)
      .onStart((e) => {
        const place = placeAt(e.x, interpolate(small.value, [0, 1], [full, narrow]), count);
        over.value = Math.round(place);
        held.value = withSpring(1, NAV_SPRING);
        runOnJS(pickUp)();
      })
      .onUpdate((e) => {
        const place = placeAt(e.x, interpolate(small.value, [0, 1], [full, narrow]), count);
        at.value = reduced ? place : withSpring(place, FOLLOW);
        const next = Math.round(place);
        if (next !== over.value) {
          over.value = next;
          runOnJS(tick)();
        }
      })
      .onEnd((_e, done) => {
        // A call or a system gesture took the finger away: stay where we were.
        const place = done ? over.value : Math.max(index, 0);
        at.value = withSpring(place, NAV_SPRING);
        if (done) runOnJS(drop)(place);
      })
      .onFinalize(() => {
        held.value = withSpring(0, NAV_SPRING);
      });
  }, [at, count, full, held, index, items, narrow, onSelect, over, reduced, setSmall, small]);

  const bar = useAnimatedStyle(() => ({
    width: interpolate(small.value, [0, 1], [full, narrow]),
    height: interpolate(small.value, [0, 1], [NAV_HEIGHT, NAV_HEIGHT_SMALL]),
  }));
  const mark = useAnimatedStyle(() => {
    const step = (interpolate(small.value, [0, 1], [full, narrow]) - PAD * 2) / count;
    const grow = held.value * 4;
    return {
      width: step + grow * 2,
      top: PAD - grow,
      bottom: PAD - grow,
      opacity: index < 0 ? held.value : 1,
      transform: [{ translateX: PAD + at.value * step - grow }],
    };
  });
  const name = useAnimatedStyle(() => ({
    height: interpolate(small.value, [0, 1], [labelHeight, 0]),
    opacity: interpolate(small.value, [0, 0.6], [1, 0], 'clamp'),
  }));

  return (
    <View
      pointerEvents="box-none"
      style={[styles.place, { bottom: navBottom(insets.bottom) }]}
      accessibilityRole="tablist"
    >
      <GestureDetector gesture={slide}>
        <Animated.View style={[styles.bar, bar]}>
          <Glass theme={theme} radius={NAV_HEIGHT / 2} />
          <Animated.View
            pointerEvents="none"
            style={[styles.mark, { backgroundColor: c.glassMark }, mark]}
          />
          {items.map(({ key, label, icon: Icon, fills, badge }) => {
            const focused = key === current;
            return (
              <Pressable
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={badge ? `${label}, ${badge}` : label}
                // iPhone: with very large text, holding a place shows its name big.
                accessibilityShowsLargeContentViewer
                accessibilityLargeContentTitle={label}
                onPress={() => {
                  if (!focused) void Haptics.selectionAsync().catch(() => undefined);
                  onSelect(key, focused);
                }}
                style={styles.item}
              >
                <View>
                  <Icon
                    size={23}
                    strokeWidth={focused ? 2.3 : 1.9}
                    color={focused ? c.brand : c.ink}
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
                <Animated.View style={[styles.name, name]}>
                  <Text
                    variant="nav"
                    weight={focused ? 700 : 500}
                    allowFontScaling={false}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                    style={{
                      color: focused ? c.brand : c.ink,
                      fontSize: theme.type.nav.fontSize * textScale,
                      lineHeight: theme.type.nav.lineHeight * textScale,
                    }}
                  >
                    {label}
                  </Text>
                </Animated.View>
              </Pressable>
            );
          })}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  place: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: { flexDirection: 'row', paddingHorizontal: PAD, borderRadius: NAV_HEIGHT / 2 },
  mark: { position: 'absolute', left: 0, borderRadius: NAV_HEIGHT / 2 },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  name: { overflow: 'hidden', justifyContent: 'center', maxWidth: '100%' },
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
});
