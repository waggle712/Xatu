import { APP_NAME } from '@xatu/config/brand';
import { lightColors, VAROR_MARK, VAROR_WORD, VarorMark } from '@xatu/ui';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Same width as `imageWidth` of the native splash (app.config.ts): the crane must not jump. */
const MARK_W = 160;
const MARK_H = MARK_W / VAROR_MARK.ratio;
const WORD_W = 168;
/** A little longer than the drawn line, so nothing shows before it starts. */
const WORD_LENGTH = 2300;

/**
 * The launch moment, once per cold start. The native splash already shows the crane on dark green,
 * so this only has to write the name under it and lift the green away: about 1.1 seconds. With
 * reduced motion the name is simply there and the page fades out. The same green in dark, because
 * the native splash cannot know what the person chose in the app.
 */
export function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const write = useSharedValue(reduced ? 1 : 0);
  const lift = useSharedValue(0);

  useEffect(() => {
    if (!reduced) {
      write.value = withTiming(1, { duration: 560, easing: Easing.inOut(Easing.cubic) });
    }
    lift.value = withDelay(
      reduced ? 350 : 700,
      withTiming(
        1,
        { duration: reduced ? 200 : 380, easing: Easing.inOut(Easing.cubic) },
        (ok) => ok && runOnJS(onDone)(),
      ),
    );
  }, [lift, onDone, reduced, write]);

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
