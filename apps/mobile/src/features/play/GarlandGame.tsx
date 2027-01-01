import { festive, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { Check, Circle as Ring } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { type Clue, type Flower, garlandOf, holds, swap } from './garland';
import { FLOWER, PLAY } from './pictures';
import { type GameProps, Table, tick, useDone, useMoves } from './Table';

const first = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Six real flowers on a string, and sentences that only one order makes true. */
export function GarlandGame({ day, size, onDone }: GameProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const garland = useMemo(() => garlandOf(day), [day]);
  const { now: order, count, move, back, restart } = useMoves(garland.start);
  const [held, setHeld] = useState<number | null>(null);
  // The newest one: two quick touches can come before the page has drawn the first.
  const hand = useRef<number | null>(null);
  const hold = (i: number | null) => {
    hand.current = i;
    setHeld(i);
  };
  const done = garland.clues.every((c) => holds(c, order));
  useDone(done, onDone);
  const width = Math.min(size, 460);
  const place = width / order.length;
  const flower = Math.min(place * 1.18, 92);
  const name = (f: Flower) => t(`play.garland.${f}`);
  const sentence = (c: Clue) =>
    first(t(`play.garland.clue.${c.kind}`, { a: name(c.a), b: 'b' in c ? name(c.b) : '' }));
  const sag = (i: number) => 26 * (1 - ((i - 2.5) / 2.9) ** 2);

  return (
    <Table
      ground={PLAY.wood}
      done={done ? t('play.garland.done') : null}
      say={done ? t('play.garland.hung') : t('play.garland.how')}
      below={
        <View style={{ gap: theme.space[2] }}>
          {garland.clues.map((c, i) => {
            const ok = holds(c, order);
            const Icon = ok ? Check : Ring;
            return (
              <View
                key={i}
                accessible
                accessibilityLabel={`${sentence(c)} ${ok ? t('play.garland.true') : t('play.garland.not')}`}
                style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'flex-start' }}
              >
                <Icon
                  size={20}
                  color={ok ? theme.colors.sage : theme.colors.inkMuted}
                  style={{ marginTop: 2 }}
                />
                <Text style={{ flex: 1 }}>{sentence(c)}</Text>
              </View>
            );
          })}
        </View>
      }
      actions={
        done
          ? [{ label: t('play.again'), onPress: restart }]
          : [
              { label: t('play.undo'), onPress: back, disabled: count === 0 },
              {
                label: t('play.hint'),
                onPress: () => {
                  const i = order.findIndex((f, k) => f !== garland.answer[k]);
                  hold(null);
                  move((o) => swap(o, i, o.indexOf(garland.answer[i]!)));
                },
              },
            ]
      }
    >
      <View style={{ width, height: flower + 64 }}>
        <Svg width={width} height={flower + 64} style={StyleSheet.absoluteFill}>
          <Path
            d={`M0 ${flower * 0.28}Q${width / 2} ${flower * 0.5 + 62} ${width} ${flower * 0.28}`}
            stroke={festive.brassDeep}
            strokeWidth={3}
            fill="none"
          />
        </Svg>
        {order.map((f, i) => (
          <Place
            key={i}
            flower={f}
            size={flower}
            x={place * (i + 0.5)}
            y={flower * 0.5 + 6 + sag(i)}
            held={held === i}
            label={t('play.garland.place', { number: i + 1, flower: name(f) })}
            disabled={done}
            onPress={() => {
              tick();
              const from = hand.current;
              if (from !== null && from !== i) move((o) => swap(o, from, i));
              hold(from === null ? i : null);
            }}
          />
        ))}
      </View>
    </Table>
  );
}

function Place({
  flower,
  size,
  x,
  y,
  held,
  label,
  disabled,
  onPress,
}: {
  flower: Flower;
  size: number;
  x: number;
  y: number;
  held: boolean;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const calm = useReducedMotion();
  const up = useSharedValue(0);
  useEffect(() => {
    const to = held ? 1 : 0;
    up.value = calm ? to : withSpring(to, { damping: 15, stiffness: 220 });
  }, [calm, held, up]);
  const lift = useAnimatedStyle(() => ({
    transform: [{ translateY: -10 * up.value }, { scale: 1 + 0.18 * up.value }],
  }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: held }}
      disabled={disabled}
      onPress={onPress}
      style={{
        position: 'absolute',
        left: x - size / 2,
        top: y - size / 2,
        width: size,
        height: size,
        zIndex: held ? 1 : 0,
      }}
    >
      <Animated.View style={lift}>
        <Image source={FLOWER[flower]} style={{ width: size, height: size }} accessible={false} />
      </Animated.View>
    </Pressable>
  );
}
