import { APP_NAME } from '@xatu/config/brand';
import { lightColors, VAROR_MARK, VAROR_WORD, VarorMark } from '@xatu/ui';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

/** The name is written and has been seen. */
const WRITTEN_MS = 700;
const WRITTEN_REDUCED_MS = 350;
/** The green lifts by then, whatever the page under it is doing. */
const LONGEST_MS = 4000;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Same width as `imageWidth` of the native splash (app.config.ts): the crane must not jump. */
const MARK_W = 160;
const MARK_H = MARK_W / VAROR_MARK.ratio;
const WORD_W = 168;
/** A little longer than the drawn line, so nothing shows before it starts. */
const WORD_LENGTH = 2300;

/**
 * The launch moment, once per cold start. The native splash already shows the crane on dark green,
 * so this only has to write the name under it and lift the green away: about 1.1 seconds. On a slow
 * phone it waits for the page (`pageDrawn`), so it never lifts from an empty one. With reduced motion the name is simply there and the page fades out. The same green in dark, because
 * the native splash cannot know what the person chose in the app.
 */
export function AnimatedSplash({ pageDrawn, onDone }: { pageDrawn: boolean; onDone: () => void }) {
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const write = useSharedValue(reduced ? 1 : 0);
  const lift = useSharedValue(0);
  const [written, setWritten] = useState(false);
  const [waitedLong, setWaitedLong] = useState(false);
  const go = waitedLong || (written && pageDrawn);

  useEffect(() => {
    if (!reduced) {
      write.value = withTiming(1, { duration: 560, easing: Easing.inOut(Easing.cubic) });
    }
    const name = setTimeout(() => setWritten(true), reduced ? WRITTEN_REDUCED_MS : WRITTEN_MS);
    const longest = setTimeout(() => setWaitedLong(true), LONGEST_MS);
    return () => {
      clearTimeout(name);
      clearTimeout(longest);
    };
  }, [reduced, write]);

  useEffect(() => {
    if (!go) return;
    lift.value = withTiming(
      1,
      { duration: reduced ? 200 : 380, easing: Easing.inOut(Easing.cubic) },
      (ok) => ok && runOnJS(onDone)(),
    );
  }, [go, lift, onDone, reduced]);

  const panel = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - lift.value }
      : { transform: [{ translateY: -lift.value * (height + 40) }] },
  );
  const word = useAnimatedProps(() => ({ strokeDashoffset: WORD_LENGTH * (1 - write.value) }));

  return (
    <Animated.View
      style={[styles.panel, { backgroundColor: lightColors.plum }, panel]}
      accessible
      accessibilityLabel={APP_NAME}
    >
      <StatusBar style="light" />
      <VarorMark height={MARK_H} onDark />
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
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  word: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
