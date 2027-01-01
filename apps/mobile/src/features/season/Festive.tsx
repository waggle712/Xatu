import { festive, type FestiveInk, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, G, Path, Use } from 'react-native-svg';
import { Press } from '../../components/varor';
import { track } from '../../lib/analytics';
import { shortDate } from '../../lib/dates';
import { useLaunch } from '../../lib/launch';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import {
  GARLAND,
  garlandShapes,
  type Garland,
  SCENE,
  type Scene,
  sceneShapes,
  type Shape,
} from './art';
import { daysUntil, type Festival, type FestivalId, festivalsOn, todayInIndia } from './calendar';

const ink = (name?: FestiveInk) => (name ? festive[name] : undefined);

function Shapes({ shapes }: { shapes: Shape[] }) {
  return shapes.map((s, i) => (
    <Path
      key={i}
      d={s.d}
      fill={ink(s.fill) ?? 'none'}
      stroke={ink(s.stroke)}
      strokeWidth={s.width}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={s.opacity}
    />
  ));
}

/** What is celebrated today, the nearest first; nothing while staff have the looks switched off. */
export function useFestivalsToday() {
  const on = useServerFlag('festival_themes');
  return on ? festivalsOn(todayInIndia()) : [];
}

export const garlandHeight = (width: number) => {
  const repeats = Math.max(2, Math.round(width / GARLAND.width));
  return { repeats, height: (width / (repeats * GARLAND.width)) * GARLAND.height };
};

/**
 * The garland of the day, hung along the top of a page like the one over a front door. It swings
 * once when it appears and then hangs still. Decoration only, so screen readers pass it by.
 */
export function GarlandStrip({ kind, width }: { kind: Garland; width: number }) {
  const id = useId();
  const calm = useReducedMotion();
  const covered = useLaunch((s) => s.covered);
  const { repeats, height } = garlandHeight(width);
  const sway = useSharedValue(0);
  useEffect(() => {
    if (calm || covered) return;
    const to = (angle: number, duration: number) =>
      withTiming(angle, { duration, easing: Easing.inOut(Easing.sin) });
    sway.value = withSequence(to(3.2, 260), to(-2.2, 420), to(1.2, 420), to(0, 420));
  }, [calm, covered, sway]);
  const hang = useAnimatedStyle(() => ({ transform: [{ skewX: `${sway.value}deg` }] }));
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, transformOrigin: 'top' }, hang]}
    >
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${repeats * GARLAND.width} ${GARLAND.height}`}
      >
        <Defs>
          <G id={id}>
            <Shapes shapes={garlandShapes(kind)} />
          </G>
        </Defs>
        {Array.from({ length: repeats }, (_, i) => (
          <Use key={i} href={`#${id}`} x={i * GARLAND.width} y={0} />
        ))}
      </Svg>
    </Animated.View>
  );
}

export function SceneArt({ scene, height }: { scene: Scene; height: number }) {
  return (
    <Svg
      width={(height * SCENE.width) / SCENE.height}
      height={height}
      viewBox={`0 0 ${SCENE.width} ${SCENE.height}`}
    >
      <Shapes shapes={sceneShapes(scene)} />
    </Svg>
  );
}

/** "Today", or "15 Jan, in 14 days"; after the day itself only its date. */
export function useFestivalWhen() {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  return (festival: Festival) => {
    const left = daysUntil(festival.day, todayInIndia());
    if (left === 0) return t('season.today');
    const date = shortDate(festival.day, language);
    return left > 0 ? `${date}, ${t('season.inDays', { count: left })}` : date;
  };
}

/** Its name until the day comes, its greeting from then on. */
export function useFestivalTitle() {
  const { t } = useTranslation();
  return (festival: Festival) =>
    t(`season.${festival.id}.${todayInIndia() >= festival.day ? 'greet' : 'name'}`);
}

export const openFestival = (id: FestivalId, source: 'home' | 'list') => {
  track('festival_opened', { festival: id, source });
  router.push(`/celebrate/${id}` as never);
};

/** The card of a festival on Home: its greeting, when it is, and its picture on its own colour. */
export function FestivalCard({ festival, onPress }: { festival: Festival; onPress: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const large = useWindowDimensions().fontScale >= 1.4;
  const when = useFestivalWhen()(festival);
  const greeting = useFestivalTitle()(festival);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${greeting}. ${when}. ${t('season.cta')}`}
      onPress={onPress}
      style={{
        minHeight: 124,
        justifyContent: 'center',
        borderRadius: theme.radius.lg,
        overflow: 'hidden',
        backgroundColor: festive[festival.ground],
      }}
    >
      <View style={{ position: 'absolute', right: -4, bottom: 2 }}>
        <SceneArt scene={festival.scene} height={120} />
      </View>
      {/* Beside the picture; large words get the whole width and the picture stands under them. */}
      <View
        style={{
          width: large ? '100%' : '60%',
          padding: theme.space[4],
          paddingBottom: large ? 116 : theme.space[4],
          gap: theme.space[1],
        }}
      >
        <Text variant="title" style={{ color: festive.cream }}>
          {greeting}
        </Text>
        <Text variant="label" weight={500} style={{ color: festive.cream }}>
          {when}
        </Text>
        <Text
          variant="label"
          style={{ color: festive.flame, textDecorationLine: 'underline', paddingTop: 2 }}
        >
          {t('season.cta')}
        </Text>
      </View>
    </Press>
  );
}
