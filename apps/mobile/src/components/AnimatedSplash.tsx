import { APP_NAME } from '@xatu/config/brand';
import { Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { Leaf } from 'lucide-react-native';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import emblem from '../../assets/brand/emblem.png';
import emblemDark from '../../assets/brand/emblem-dark.png';
import wordmark from '../../assets/brand/wordmark.png';
import wordmarkDark from '../../assets/brand/wordmark-dark.png';

const EMBLEM_W = 200;
const EMBLEM_H = EMBLEM_W * (217 / 289);
const WORD_H = 58;
const WORD_W = WORD_H * (237 / 70);

/**
 * Launch animation over the native splash (same cream background, so the hand-over is seamless):
 * ambient light, drifting leaves, the emblem settles, a green glow, the wordmark reveals, then
 * the tagline. About 2.8 s; with reduced motion it is a short, still fade.
 */
export function AnimatedSplash({ onDone }: { onDone: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const dark = theme.scheme === 'dark';

  const emblemIn = useSharedValue(reduced ? 1 : 0);
  const glow = useSharedValue(0);
  const reveal = useSharedValue(reduced ? 1 : 0);
  const tagline = useSharedValue(reduced ? 1 : 0);
  const ambient = useSharedValue(0);
  const out = useSharedValue(1);

  useEffect(() => {
    const finish = () => onDone();
    if (reduced) {
      out.value = withDelay(
        700,
        withTiming(0, { duration: 250 }, (ok) => ok && runOnJS(finish)()),
      );
      return;
    }
    ambient.value = withRepeat(
      withTiming(1, { duration: 2400, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    emblemIn.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.back(1.4)) });
    glow.value = withDelay(
      650,
      withSequence(withTiming(1, { duration: 500 }), withTiming(0.45, { duration: 700 })),
    );
    reveal.value = withDelay(
      950,
      withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }),
    );
    tagline.value = withDelay(1550, withTiming(1, { duration: 600 }));
    out.value = withDelay(
      2650,
      withTiming(0, { duration: 380 }, (ok) => ok && runOnJS(finish)()),
    );
  }, [ambient, emblemIn, glow, onDone, out, reduced, reveal, tagline]);

  const container = useAnimatedStyle(() => ({ opacity: out.value }));
  const emblemStyle = useAnimatedStyle(() => ({
    opacity: emblemIn.value,
    transform: [
      { translateY: (1 - emblemIn.value) * 24 },
      { scale: 0.82 + emblemIn.value * 0.18 },
      { rotate: `${(1 - emblemIn.value) * -8}deg` },
    ],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
    transform: [{ scale: 0.8 + glow.value * 0.35 }],
  }));
  const wordStyle = useAnimatedStyle(() => ({ width: WORD_W * reveal.value }));
  const taglineStyle = useAnimatedStyle(() => ({
    opacity: tagline.value,
    transform: [{ translateY: (1 - tagline.value) * 10 }],
  }));
  const ambientA = useAnimatedStyle(() => ({
    opacity: 0.35 + ambient.value * 0.25,
    transform: [{ scale: 1 + ambient.value * 0.08 }],
  }));
  const ambientB = useAnimatedStyle(() => ({ opacity: 0.25 + (1 - ambient.value) * 0.2 }));

  const leaves = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => ({
        x: ((i * 97) % 100) / 100,
        size: 14 + ((i * 7) % 12),
        delay: i * 180,
        drift: (i % 2 ? 1 : -1) * (20 + ((i * 13) % 30)),
        duration: 2600 + ((i * 211) % 900),
      })),
    [],
  );

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100,
        },
        container,
      ]}
      accessible
      accessibilityLabel={`${APP_NAME}. ${t('v.tagline')}`}
    >
      {/* Ambient light */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: width * 1.3,
            height: width * 1.3,
            borderRadius: width,
            top: -width * 0.45,
            left: -width * 0.4,
            backgroundColor: dark ? '#1F3423' : '#E9EDCF',
          },
          ambientA,
        ]}
      />
      <Animated.View
        style={[
          {
            position: 'absolute',
            width: width,
            height: width,
            borderRadius: width,
            bottom: -width * 0.35,
            right: -width * 0.4,
            backgroundColor: dark ? '#26381F' : '#F3DDCB',
          },
          ambientB,
        ]}
      />
      {/* Leaves */}
      {!reduced
        ? leaves.map((l, i) => <FallingLeaf key={i} {...l} width={width} height={height} />)
        : null}

      <View style={{ alignItems: 'center' }}>
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: EMBLEM_H * 0.1,
              width: EMBLEM_W * 1.1,
              height: EMBLEM_W * 1.1,
              borderRadius: EMBLEM_W,
              backgroundColor: dark ? 'rgba(169,204,147,0.18)' : 'rgba(122,140,78,0.18)',
            },
            glowStyle,
          ]}
        />
        <Animated.View style={emblemStyle}>
          <Image
            source={dark ? emblemDark : emblem}
            style={{ width: EMBLEM_W, height: EMBLEM_H }}
            contentFit="contain"
          />
        </Animated.View>
        <Animated.View
          style={[
            { height: WORD_H, overflow: 'hidden', marginTop: 8, alignItems: 'flex-start' },
            wordStyle,
          ]}
        >
          <Image
            source={dark ? wordmarkDark : wordmark}
            style={{ width: WORD_W, height: WORD_H }}
            contentFit="contain"
          />
        </Animated.View>
        <Animated.View style={[{ alignItems: 'center', marginTop: 20, gap: 4 }, taglineStyle]}>
          <Text variant="title" color="brand" style={{ textAlign: 'center' }}>
            {t('v.tagline')}
          </Text>
          <Text variant="label" color="inkMuted" style={{ textAlign: 'center' }}>
            நம்ம ஊரு கைவண்ணம்
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function FallingLeaf({
  x,
  size,
  delay,
  drift,
  duration,
  width,
  height,
}: {
  x: number;
  size: number;
  delay: number;
  drift: number;
  duration: number;
  width: number;
  height: number;
}) {
  const theme = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration, easing: Easing.inOut(Easing.quad) }));
  }, [delay, duration, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value === 0 ? 0 : p.value < 0.8 ? 0.55 : (1 - p.value) * 2.75,
    transform: [
      { translateX: x * width + Math.sin(p.value * Math.PI * 2) * drift },
      { translateY: -40 + p.value * height * 0.75 },
      { rotate: `${p.value * 300 + drift}deg` },
    ],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, style]}>
      <Leaf size={size} color={theme.colors.brandFill} fill={theme.colors.sageSoft} />
    </Animated.View>
  );
}
