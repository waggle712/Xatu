import { lightColors, VAROR_MARK } from '@xatu/ui';
import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

const [LEFT, TOP, WIDTH, HEIGHT] = VAROR_MARK.viewBox.split(' ').map(Number) as [
  number,
  number,
  number,
  number,
];
const pivot = (x: number, y: number) =>
  `${((x - LEFT) / WIDTH) * 100}% ${((y - TOP) / HEIGHT) * 100}%`;

/** Where the wing is joined on, and where the bag hangs from the beak (logo units). */
const SHOULDER = pivot(430, 505);
const BEAK = pivot(757, 490);

/**
 * The crane of the logo, cut at its two joints so it can fly: the wing beats and the bag swings.
 * With both values at 0 it is the logo, line for line; only the parts move, nothing is redrawn.
 * The cuts overlap in one flat colour, so no seam shows while it is still.
 */
export function LiveCrane({
  width,
  wing,
  bag,
}: {
  width: number;
  /** -1 (wing down) to 1 (wing up). */
  wing: SharedValue<number>;
  /** -1 to 1, as the bag swings. */
  bag: SharedValue<number>;
}) {
  const id = useId();
  const height = width / VAROR_MARK.ratio;
  const beat = useAnimatedStyle(() => ({
    transform: [{ rotate: `${wing.value * 15}deg` }, { scaleY: 1 - Math.abs(wing.value) * 0.08 }],
  }));
  const swing = useAnimatedStyle(() => ({ transform: [{ rotate: `${bag.value * 11}deg` }] }));
  const sheet = { width, height, viewBox: VAROR_MARK.viewBox };
  const body = lightColors.onPlum;

  return (
    <View style={{ width, height }} pointerEvents="none">
      <Svg {...sheet} style={StyleSheet.absoluteFill}>
        <Defs>
          <ClipPath id={`${id}body`}>
            <Path d="M420 224H834V496H712V800H130V590H420Z" />
          </ClipPath>
        </Defs>
        <Path d={VAROR_MARK.belly} fill={lightColors.brandFill} />
        <G clipPath={`url(#${id}body)`}>
          <Path d={VAROR_MARK.body} fill={body} />
        </G>
        <Path d={VAROR_MARK.eye} fill={body} />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: SHOULDER }, beat]}>
        <Svg {...sheet}>
          <Defs>
            <ClipPath id={`${id}wing`}>
              <Rect x={130} y={224} width={312} height={366} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${id}wing)`}>
            <Path d={VAROR_MARK.body} fill={body} />
          </G>
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: BEAK }, swing]}>
        <Svg {...sheet}>
          <Defs>
            <ClipPath id={`${id}bag`}>
              <Rect x={712} y={492} width={122} height={70} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${id}bag)`}>
            <Path d={VAROR_MARK.body} fill={body} />
          </G>
          <Rect {...VAROR_MARK.bag} fill={lightColors.coral} />
        </Svg>
      </Animated.View>
    </View>
  );
}
