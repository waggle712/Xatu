import { Button, festive, Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Pressable, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { SimplePage } from '../../components/SimplePage';
import { Block, SectionTitle } from '../../components/varor';
import { track } from '../../lib/analytics';
import { useFeed } from '../discovery/api';
import { TileGrid } from '../discovery/ProductTile';
import { useBuyerLocation } from '../discovery/useBuyerLocation';
import { todayInIndia } from '../season/calendar';
import {
  type Drawing,
  EMPTY,
  endOf,
  hint,
  isDone,
  isStuck,
  type Kolam,
  KOLAM_SIZE,
  kolamOf,
  reach,
  undo,
} from './kolam';
import { rememberKolam, useKolamDays } from './played';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedG = Animated.createAnimatedComponent(G);

/** How near a finger must come to a dot, in the units of the drawing. */
const NEAR = 25;
const PETAL_INKS = ['rose', 'turmeric', 'leafLight'] as const;

/** Today's kolam: draw every line once, without lifting off the lines. */
export function KolamScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const day = useState(todayInIndia)[0];
  const kolam = useMemo(() => kolamOf(day), [day]);
  const days = useKolamDays();
  const [drawing, setDrawing] = useState<Drawing>(EMPTY);
  const [shown, setShown] = useState<number | null>(null);
  const done = isDone(kolam, drawing);
  const stuck = isStuck(kolam, drawing);
  const location = useBuyerLocation();
  const feed = useFeed(location.point, null);
  const items = feed.data?.pages.flatMap((p) => p.items).slice(0, 6) ?? [];

  useEffect(() => track('play_started', { game: 'kolam' }), []);
  useEffect(() => {
    if (!done) return;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    AccessibilityInfo.announceForAccessibility(t('play.kolam.done'));
    track('play_finished', { game: 'kolam' });
    void rememberKolam(day);
  }, [day, done, t]);

  const arrive = useCallback(
    (dot: number) => {
      setShown(null);
      setDrawing((d) => reach(kolam, d, dot));
    },
    [kolam],
  );

  const say = done
    ? t('play.kolam.tomorrow')
    : stuck
      ? t('play.kolam.stuck')
      : drawing.drawn.length === 0
        ? t('play.kolam.how')
        : t('play.kolam.progress', { done: drawing.drawn.length, total: kolam.lines.length });

  return (
    <SimplePage title={t('play.kolam.title')} flush>
      <View
        style={{
          backgroundColor: theme.colors.plum,
          alignItems: 'center',
          paddingVertical: theme.space[4],
          gap: theme.space[3],
        }}
      >
        <KolamBoard
          kolam={kolam}
          size={Math.min(contentWidth, 420)}
          drawing={drawing}
          shown={shown}
          onReach={arrive}
        />
        <View
          style={{ paddingHorizontal: theme.space[4], gap: theme.space[1], minHeight: 56 }}
          accessibilityLiveRegion="polite"
        >
          {done ? (
            <Text variant="title" color="onPlum" style={{ textAlign: 'center' }}>
              {t('play.kolam.done')}
            </Text>
          ) : null}
          <Text color="onPlum" style={{ textAlign: 'center' }}>
            {say}
          </Text>
        </View>
      </View>
      <Block>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {done ? (
            <Button
              variant="secondary"
              label={t('play.kolam.again')}
              onPress={() => setDrawing(EMPTY)}
            />
          ) : (
            <>
              <Button
                variant="secondary"
                label={t('play.kolam.undo')}
                disabled={drawing.start === null}
                onPress={() => {
                  setShown(null);
                  setDrawing(undo);
                }}
              />
              <Button
                variant="secondary"
                label={t('play.kolam.hint')}
                onPress={() => {
                  // No way on from here: one line back at a time, until there is one.
                  let d = drawing;
                  while (hint(kolam, d) === null) d = undo(d);
                  setDrawing(d);
                  setShown(hint(kolam, d));
                }}
              />
            </>
          )}
        </View>
        {days.length > 0 ? (
          <Text color="inkMuted">{t('play.kolam.count', { count: days.length })}</Text>
        ) : null}
      </Block>
      {done && items.length > 0 ? (
        <Block>
          <SectionTitle title={t('play.made')} />
          <TileGrid items={items} width={contentWidth} source="feed" dense />
        </Block>
      ) : null}
    </SimplePage>
  );
}

function KolamBoard({
  kolam,
  size,
  drawing,
  shown,
  onReach,
}: {
  kolam: Kolam;
  size: number;
  drawing: Drawing;
  /** The dot a hint points at. */
  shown: number | null;
  onReach: (dot: number) => void;
}) {
  const { t } = useTranslation();
  const calm = useReducedMotion();
  const scale = size / KOLAM_SIZE;
  const at = endOf(kolam, drawing);
  const done = isDone(kolam, drawing);
  const finger = useSharedValue<[number, number] | null>(null);
  const from = at === null || done ? null : kolam.dots[at]!;
  const fx = from?.[0] ?? 0;
  const fy = from?.[1] ?? 0;
  const loose = useAnimatedProps(() => ({
    d:
      finger.value && fx
        ? `M${fx} ${fy}L${finger.value[0]} ${finger.value[1]}`
        : `M${fx} ${fy}L${fx} ${fy}`,
  }));

  const bloom = useSharedValue(0);
  useEffect(() => {
    bloom.value = done
      ? calm
        ? 1
        : withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })
      : 0;
  }, [bloom, calm, done]);
  const petals = useAnimatedProps(() => ({ opacity: bloom.value }));
  const pulse = useAnimatedStyle(() => ({ transform: [{ scale: 1 + bloom.value * 0.03 }] }));
  const beat = useSharedValue(1);
  useEffect(() => {
    if (shown === null || calm) return;
    beat.value = withSequence(
      withTiming(1.7, { duration: 220 }),
      withTiming(1, { duration: 260 }),
      withTiming(1.7, { duration: 220 }),
      withTiming(1, { duration: 260 }),
    );
  }, [beat, calm, shown]);
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: beat.value }] }));

  const count = drawing.drawn.length;
  useEffect(() => {
    if (count > 0) void Haptics.selectionAsync().catch(() => undefined);
  }, [count]);

  // The finger may be faster than the screen: every dot on its way counts, in order, whatever has
  // been drawn on the screen so far (`reach` decides with the newest drawing).
  const slide = useMemo(() => {
    let before: readonly [number, number] | null = null;
    let resting: number | null = null;
    const move = (x: number, y: number) => {
      const to = [x / scale, y / scale] as const;
      const from = before ?? to;
      const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 10));
      for (let i = 1; i <= steps; i++) {
        const px = from[0] + ((to[0] - from[0]) * i) / steps;
        const py = from[1] + ((to[1] - from[1]) * i) / steps;
        const dot = kolam.dots.findIndex(([a, b]) => Math.hypot(a - px, b - py) <= NEAR);
        // Once per visit: a finger resting on a dot must not draw a petal's second line back.
        if (dot === -1) resting = null;
        else if (dot !== resting) {
          resting = dot;
          onReach(dot);
        }
      }
      before = to;
      finger.value = [to[0], to[1]];
    };
    return Gesture.Pan()
      .runOnJS(true)
      .minDistance(0)
      .enabled(!done)
      .onBegin((e) => move(e.x, e.y))
      .onUpdate((e) => move(e.x, e.y))
      .onFinalize(() => {
        before = null;
        resting = null;
        finger.value = null;
      });
  }, [done, finger, kolam, onReach, scale]);

  return (
    <GestureDetector gesture={slide}>
      <Animated.View style={[{ width: size, height: size }, pulse]} collapsable={false}>
        <Svg width={size} height={size} viewBox={`0 0 ${KOLAM_SIZE} ${KOLAM_SIZE}`}>
          <AnimatedG animatedProps={petals}>
            {kolam.petals.map((p, i) => (
              <Path key={i} d={p.d} fill={festive[PETAL_INKS[p.colour]]} />
            ))}
          </AnimatedG>
          {/* The figure to follow, faint, like the lines of yesterday's kolam. */}
          {kolam.lines.map((l, i) => (
            <Path
              key={i}
              d={l.d}
              stroke={festive.cream}
              strokeWidth={2}
              opacity={0.3}
              fill="none"
              strokeDasharray="1 7"
              strokeLinecap="round"
            />
          ))}
          {drawing.drawn.map((i) => (
            <Path
              key={i}
              d={kolam.lines[i]!.d}
              stroke={festive.cream}
              strokeWidth={6}
              strokeLinecap="round"
              fill="none"
            />
          ))}
          {from ? (
            <AnimatedPath
              animatedProps={loose}
              stroke={festive.cream}
              strokeWidth={4}
              opacity={0.55}
              strokeLinecap="round"
            />
          ) : null}
          {kolam.dots.map(([x, y], i) => (
            <Circle
              key={i}
              cx={x}
              cy={y}
              r={i === at && !done ? 10 : 6.5}
              fill={i === at && !done ? festive.turmeric : festive.cream}
            />
          ))}
        </Svg>
        {shown !== null ? (
          <Animated.View
            pointerEvents="none"
            style={[
              {
                position: 'absolute',
                left: kolam.dots[shown]![0] * scale - 16,
                top: kolam.dots[shown]![1] * scale - 16,
                width: 32,
                height: 32,
                borderRadius: 16,
                borderWidth: 3,
                borderColor: festive.turmeric,
              },
              ringStyle,
            ]}
          />
        ) : null}
        {/* Every dot is a button too: nothing can only be done by sliding. */}
        {done
          ? null
          : kolam.dots.map(([x, y], i) => (
              <Pressable
                key={i}
                accessibilityRole="button"
                accessibilityLabel={t('play.kolam.dot', { number: i + 1 })}
                accessibilityState={{ selected: i === at }}
                onAccessibilityTap={() => onReach(i)}
                style={{
                  position: 'absolute',
                  left: x * scale - 24,
                  top: y * scale - 24,
                  width: 48,
                  height: 48,
                }}
              />
            ))}
      </Animated.View>
    </GestureDetector>
  );
}

/** A kolam as a small picture, finished and in colour. */
export function KolamPicture({
  kolam,
  size,
  plain,
}: {
  kolam: Kolam;
  size: number;
  plain?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${KOLAM_SIZE} ${KOLAM_SIZE}`}>
      {plain
        ? null
        : kolam.petals.map((p, i) => <Path key={i} d={p.d} fill={festive[PETAL_INKS[p.colour]]} />)}
      {kolam.lines.map((l, i) => (
        <Path
          key={i}
          d={l.d}
          stroke={festive.cream}
          strokeWidth={7}
          strokeLinecap="round"
          fill="none"
        />
      ))}
      {kolam.dots.map(([x, y], i) => (
        <Circle key={i} cx={x} cy={y} r={11} fill={festive.cream} />
      ))}
    </Svg>
  );
}
