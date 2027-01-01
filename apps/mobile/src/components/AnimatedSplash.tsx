import { APP_NAME } from '@xatu/config/brand';
import { lightColors, Text, VAROR_MARK, VAROR_WORD } from '@xatu/ui';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { festivalsOn, todayInIndia } from '../features/season/calendar';
import { useServerFlag } from '../features/flags/api';
import { LiveCrane } from './LiveCrane';

/** The name is written and has been seen. */
const WRITTEN_MS = 950;
const WRITTEN_REDUCED_MS = 350;
/** The green lifts by then, whatever the page under it is doing. */
const LONGEST_MS = 4000;
/** One beat of the wing, up and down. */
const BEAT_MS = 440;

const AnimatedPath = Animated.createAnimatedComponent(Path);

const MARK_W = 160;
/**
 * How large the native splash shows the crane, against MARK_W: its picture is 160 wide
 * (`imageWidth` in app.config.ts) with a margin around the crane. Starting at this size the crane
 * does not jump when this page takes over; it grows from there.
 */
const NATIVE = 859 / 1024;
const MARK_H = MARK_W / VAROR_MARK.ratio;
const WORD_W = 168;
/** A little longer than the drawn line, so nothing shows before it starts. */
const WORD_LENGTH = 2300;
/** How far the green hangs down on the left while it is pulled away. */
const HEM = 90;

/**
 * The launch moment, once per cold start. The native splash already shows the crane on dark green;
 * here it comes alive: the wing beats, the bag swings, and the name is written under it. Then it
 * flies off and takes the green with it, and Home is there: about 1.5 seconds. On a slow phone it
 * keeps flying on the spot until the page is ready (`pageDrawn`), so it never lifts from an empty
 * one. On a festival day the greeting stands under the name. With reduced motion everything is
 * simply there and the page fades out. The same green in dark, because the native splash cannot
 * know what the person chose in the app.
 */
export function AnimatedSplash({ pageDrawn, onDone }: { pageDrawn: boolean; onDone: () => void }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const themes = useServerFlag('festival_themes');
  const today = todayInIndia();
  // From the day itself on, not in the days before it.
  const festival = themes ? festivalsOn(today).find((f) => f.day <= today) : undefined;
  const wing = useSharedValue(0);
  const bag = useSharedValue(0);
  const grow = useSharedValue(0);
  const write = useSharedValue(reduced ? 1 : 0);
  const fly = useSharedValue(0);
  const lift = useSharedValue(0);
  const [written, setWritten] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const go = waitedLong || (written && pageDrawn);

  useEffect(() => {
    if (!reduced) {
      const ease = Easing.inOut(Easing.sin);
      const swing = (to: number, duration: number) => withTiming(to, { duration, easing: ease });
      // From the still picture into the first beat, then over and over.
      wing.value = withSequence(
        swing(1, BEAT_MS / 2),
        withRepeat(swing(-1, BEAT_MS / 2), -1, true),
      );
      bag.value = withSequence(swing(-1, 320), withRepeat(swing(1, 560), -1, true));
      grow.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
      write.value = withDelay(
        200,
        withTiming(1, { duration: 620, easing: Easing.inOut(Easing.cubic) }),
      );
    }
    const name = setTimeout(() => setWritten(true), reduced ? WRITTEN_REDUCED_MS : WRITTEN_MS);
    const longest = setTimeout(() => setWaitedLong(true), LONGEST_MS);
    return () => {
      clearTimeout(name);
      clearTimeout(longest);
    };
  }, [bag, grow, reduced, wing, write]);

  useEffect(() => {
    if (!go) return;
    const done = (ok?: boolean) => {
      'worklet';
      if (ok) runOnJS(onDone)();
    };
    if (reduced) {
      lift.value = withTiming(1, { duration: 200 }, done);
      return;
    }
    fly.value = withTiming(1, { duration: 560, easing: Easing.in(Easing.quad) });
    // The green follows the crane, a moment later.
    lift.value = withDelay(
      140,
      withTiming(1, { duration: 440, easing: Easing.inOut(Easing.cubic) }, done),
    );
  }, [fly, go, lift, onDone, reduced]);

  const panel = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - lift.value }
      : { transform: [{ translateY: -lift.value * (height + HEM) }] },
  );
  const crane = useAnimatedStyle(() => {
    const size = NATIVE + (1 - NATIVE) * grow.value;
    if (reduced) return { opacity: 1 - lift.value, transform: [{ scale: size }] };
    return {
      transform: [
        { translateX: fly.value * width * 0.85 },
        // It dips before it goes, and it rises a little with every beat.
        {
          translateY:
            interpolate(fly.value, [0, 0.16, 1], [0, 12, -height * 0.62]) - wing.value * 3,
        },
        { rotate: `${interpolate(fly.value, [0, 0.16, 1], [0, 5, -20])}deg` },
        { scale: size + fly.value * 0.25 },
      ],
    };
  });
  const ring = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(1, fly.value * 2.5),
    transform: [{ scale: NATIVE + (1 - NATIVE) * grow.value + fly.value * 0.5 }],
  }));
  const word = useAnimatedProps(() => ({ strokeDashoffset: WORD_LENGTH * (1 - write.value) }));
  const greeting = useAnimatedStyle(() => ({ opacity: Math.max(0, write.value * 2 - 1) }));

  return (
    <View
      style={styles.cover}
      pointerEvents={go ? 'none' : 'auto'}
      accessible
      accessibilityLabel={APP_NAME}
    >
      <StatusBar style="light" />
      <Animated.View style={[styles.panel, { backgroundColor: lightColors.plum }, panel]}>
        <Animated.View style={ring}>
          <Svg width={MARK_W} height={MARK_H} viewBox={VAROR_MARK.viewBox}>
            <Path d={VAROR_MARK.ring} fill={lightColors.brandFill} />
          </Svg>
        </Animated.View>
        {/* Outside the centring, so the crane stays exactly where the native splash had it. */}
        <View style={[styles.word, { top: height / 2 + MARK_H / 2 + 20 }]}>
          <Svg width={WORD_W} height={WORD_W / VAROR_WORD.ratio} viewBox={VAROR_WORD.viewBox}>
            <AnimatedPath
              d={VAROR_WORD.path}
              stroke={lightColors.onPlum}
              strokeWidth={VAROR_WORD.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={[WORD_LENGTH, WORD_LENGTH]}
              fill="none"
              animatedProps={word}
            />
          </Svg>
          {festival ? (
            <Animated.View style={[styles.greeting, greeting]}>
              <Text variant="heading" style={{ color: lightColors.onPlum, textAlign: 'center' }}>
                {t(`season.${festival.id}.greet`)}
              </Text>
            </Animated.View>
          ) : null}
        </View>
        {/* The hem of the green: it hangs on the left, as the crane pulls on the right. */}
        <Svg
          style={styles.hem}
          width="100%"
          height={HEM}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <Path d="M0 0H100C78 4 58 100 0 92Z" fill={lightColors.plum} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.crane, crane]}>
        <LiveCrane width={MARK_W} wing={wing} bag={bag} />
      </Animated.View>
    </View>
  );
}

const centred = {
  ...StyleSheet.absoluteFill,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 100 },
  panel: centred,
  crane: { ...centred, pointerEvents: 'none' },
  word: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  greeting: { marginTop: 22, paddingHorizontal: 32 },
  hem: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: -1 },
});
