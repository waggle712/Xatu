import { festive, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Blend } from '../../components/Blend';
import { Press } from '../../components/varor';
import { track } from '../../lib/analytics';
import { shortDate } from '../../lib/dates';
import { useLaunch } from '../../lib/launch';
import { useSession } from '../../store/session';
import { useServerFlag } from '../flags/api';
import { daysUntil, type Festival, type FestivalId, festivalsOn, todayInIndia } from './calendar';
import { GARLAND, type Garland, PHOTO } from './pictures';

/** What is celebrated today, the nearest first; nothing while staff have the looks switched off. */
export function useFestivalsToday() {
  const on = useServerFlag('festival_themes');
  return on ? festivalsOn(todayInIndia()) : [];
}

/** One piece of a garland on the screen; as many as it takes hang next to each other. */
const PIECE = { width: 300, height: 53 };

/**
 * The garland of the day, hung along the top of a page like the one over a front door. It swings
 * once when it appears and then hangs still. Decoration only, so screen readers pass it by.
 */
export function GarlandStrip({ kind, width }: { kind: Garland; width: number }) {
  const calm = useReducedMotion();
  const covered = useLaunch((s) => s.covered);
  const sway = useSharedValue(0);
  useEffect(() => {
    if (calm || covered) return;
    const to = (angle: number, duration: number) =>
      withTiming(angle, { duration, easing: Easing.inOut(Easing.sin) });
    sway.value = withSequence(to(3.2, 260), to(-2.2, 420), to(1.2, 420), to(0, 420));
  }, [calm, covered, sway]);
  const hang = useAnimatedStyle(() => ({ transform: [{ skewX: `${sway.value}deg` }] }));
  // An odd number of pieces around the middle, so the page's middle is the garland's middle.
  const pieces = Math.ceil((width / PIECE.width - 1) / 2) * 2 + 1;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width, height: PIECE.height, alignItems: 'center', overflow: 'hidden' }}
    >
      <Animated.View style={[{ flexDirection: 'row', transformOrigin: 'top' }, hang]}>
        {Array.from({ length: pieces }, (_, i) => (
          <Image key={i} source={GARLAND[kind]} style={PIECE} accessible={false} />
        ))}
      </Animated.View>
    </View>
  );
}

/** The photo of a festival, which runs out into the festival's colour where words follow. */
export function FestivalPhoto({
  festival,
  aspectRatio,
  into,
}: {
  festival: Festival & { id: FestivalId };
  aspectRatio: number;
  /** How far up the colour reaches; 0 for a plain photo. */
  into: number;
}) {
  return (
    <View style={{ aspectRatio }}>
      <Image
        source={PHOTO[festival.id]}
        contentFit="cover"
        accessible={false}
        style={{ flex: 1, backgroundColor: festive[festival.ground] }}
      />
      {into > 0 ? <Blend color={festive[festival.ground]} size={into} from="bottom" /> : null}
    </View>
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

/** The card of a festival on Home: its photo, its greeting, and when it is. */
export function FestivalCard({
  festival,
  onPress,
}: {
  festival: Festival & { id: FestivalId };
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const when = useFestivalWhen()(festival);
  const greeting = useFestivalTitle()(festival);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${greeting}. ${when}. ${t('season.cta')}`}
      onPress={onPress}
      style={{
        borderRadius: theme.radius.lg,
        overflow: 'hidden',
        backgroundColor: festive[festival.ground],
      }}
    >
      <FestivalPhoto festival={festival} aspectRatio={2.1} into={72} />
      <View
        style={{
          marginTop: -theme.space[4],
          paddingHorizontal: theme.space[4],
          paddingBottom: theme.space[4],
          gap: theme.space[1],
        }}
      >
        <Text variant="title" style={{ color: festive.cream }}>
          {greeting}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            columnGap: theme.space[4],
          }}
        >
          <Text variant="label" weight={500} style={{ color: festive.cream }}>
            {when}
          </Text>
          <Text variant="label" style={{ color: festive.flame, textDecorationLine: 'underline' }}>
            {t('season.cta')}
          </Text>
        </View>
      </View>
    </Press>
  );
}
