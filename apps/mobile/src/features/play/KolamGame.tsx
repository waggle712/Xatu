import { festive } from '@xatu/ui';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable } from 'react-native';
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
import { Powder } from './Powder';
import { type GameProps, Table, tick, useDone } from './Table';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedG = Animated.createAnimatedComponent(G);

/** How near a finger must come to a dot, in the units of the drawing. */
const NEAR = 25;
const PETAL_INKS = ['rose', 'turmeric', 'leafLight'] as const;

/** The kolam of the day in rice flour: every line once, without lifting off the lines. */
export function KolamGame({ day, size, onDone }: GameProps) {
  const { t } = useTranslation();
  const kolam = useMemo(() => kolamOf(day), [day]);
  const [drawing, setDrawing] = useState<Drawing>(EMPTY);
  const [shown, setShown] = useState<number | null>(null);
  const done = isDone(kolam, drawing);
  useDone(done, onDone);

  const arrive = useCallback(
    (dot: number) => {
      setShown(null);
      setDrawing((d) => reach(kolam, d, dot));
    },
    [kolam],
  );

  return (
    <Table
      done={done ? t('play.kolam.done') : null}
      say={
        done || drawing.drawn.length > 0
          ? isStuck(kolam, drawing)
            ? t('play.kolam.stuck')
            : t('play.kolam.progress', { done: drawing.drawn.length, total: kolam.lines.length })
          : t('play.kolam.how')
      }
      next={shown === null ? null : t('play.kolam.dot', { number: shown + 1 })}
      actions={
        done
          ? [{ label: t('play.again'), onPress: () => setDrawing(EMPTY) }]
          : [
              {
                label: t('play.undo'),
                disabled: drawing.start === null,
                onPress: () => {
                  setShown(null);
                  setDrawing(undo);
                },
              },
              {
                label: t('play.hint'),
                onPress: () => {
                  // No way on from here: one line back at a time, until there is one.
                  let d = drawing;
                  while (hint(kolam, d) === null) d = undo(d);
                  setDrawing(d);
                  setShown(hint(kolam, d));
                },
              },
            ]
      }
    >
      <KolamBoard
        kolam={kolam}
        size={Math.min(size, 420)}
        drawing={drawing}
        shown={shown}
        onReach={arrive}
      />
    </Table>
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
  // A small figure is drawn larger: the floor shows as much as the kolam needs, and a rim.
  const edge = useMemo(() => {
    const middle = KOLAM_SIZE / 2;
    const reaches = kolam.lines.flatMap((l) =>
      (l.d.match(/-?[\d.]+/g) ?? []).map((n) => Math.abs(Number(n) - middle)),
    );
    return Math.max(0, middle - Math.max(...reaches) - 18);
  }, [kolam]);
  const scale = size / (KOLAM_SIZE - edge * 2);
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
    if (count > 0) tick();
  }, [count]);

  // The finger may be faster than the screen: every dot on its way counts, in order, whatever has
  // been drawn on the screen so far (`reach` decides with the newest drawing).
  const slide = useMemo(() => {
    let before: readonly [number, number] | null = null;
    let resting: number | null = null;
    const move = (x: number, y: number) => {
      const to = [x / scale + edge, y / scale + edge] as const;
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
  }, [done, edge, finger, kolam, onReach, scale]);

  return (
    <GestureDetector gesture={slide}>
      <Animated.View style={[{ width: size, height: size }, pulse]} collapsable={false}>
        <Svg width={size} height={size} viewBox={`${edge} ${edge} ${size / scale} ${size / scale}`}>
          <AnimatedG animatedProps={petals}>
            {kolam.petals.map((p, i) => (
              <Path key={i} d={p.d} fill={festive[PETAL_INKS[p.colour]]} opacity={0.72} />
            ))}
          </AnimatedG>
          {/* The figure to follow, faint, like the lines of yesterday's kolam. */}
          {kolam.lines.map((l, i) => (
            <Path
              key={i}
              d={l.d}
              stroke={festive.cream}
              strokeWidth={2 / scale}
              opacity={0.3}
              fill="none"
              strokeDasharray={[1 / scale, 7 / scale]}
              strokeLinecap="round"
            />
          ))}
          {drawing.drawn.map((i) => (
            <Powder key={i} d={kolam.lines[i]!.d} width={5 / scale} />
          ))}
          {from ? (
            <AnimatedPath
              animatedProps={loose}
              stroke={festive.cream}
              strokeWidth={4 / scale}
              opacity={0.55}
              strokeLinecap="round"
            />
          ) : null}
          {kolam.dots.map(([x, y], i) => (
            <Circle
              key={i}
              cx={x}
              cy={y}
              r={(i === at && !done ? 10 : 6) / scale}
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
                left: (kolam.dots[shown]![0] - edge) * scale - 16,
                top: (kolam.dots[shown]![1] - edge) * scale - 16,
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
                  left: (x - edge) * scale - 24,
                  top: (y - edge) * scale - 24,
                  width: 48,
                  height: 48,
                }}
              />
            ))}
      </Animated.View>
    </GestureDetector>
  );
}
