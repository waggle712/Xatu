import { festive } from '@xatu/ui';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { allLit, lampsOf, touch, wayToLight } from './lamps';
import { PLAY } from './pictures';
import { Powder } from './Powder';
import { type GameProps, Table, tick, useDone, useMoves } from './Table';

/** Real clay lamps on a kolam: a touch turns a lamp and every lamp its white lines lead to. */
export function LampsGame({ day, size, onDone }: GameProps) {
  const { t } = useTranslation();
  const lamps = useMemo(() => lampsOf(day), [day]);
  const { now: lit, count, move, back, restart } = useMoves(lamps.start);
  const [shown, setShown] = useState<number | null>(null);
  const done = allLit(lamps, lit);
  useDone(done, onDone);
  const side = Math.min(size, 400);
  // The picture is the lamp and its light: the lamp itself is a little over half of it.
  const picture = side * 0.36;
  const burning = lamps.at.filter((_, i) => (lit >> i) & 1).length;

  return (
    <Table
      done={done ? t('play.lamps.done') : null}
      say={
        done || count > 0
          ? t('play.lamps.progress', { lit: burning, total: lamps.at.length })
          : t('play.lamps.how')
      }
      next={shown === null ? null : t('play.lamps.name', { number: shown + 1 })}
      actions={
        done
          ? [{ label: t('play.again'), onPress: restart }]
          : [
              { label: t('play.undo'), onPress: back, disabled: count === 0 },
              {
                label: t('play.hint'),
                onPress: () => setShown(wayToLight(lamps, lit)?.[0] ?? null),
              },
            ]
      }
    >
      <View style={{ width: side, height: side }}>
        <Svg width={side} height={side} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          {lamps.lines.map(([a, b], i) => (
            <Powder
              key={i}
              d={`M${lamps.at[a]!.join(' ')}L${lamps.at[b]!.join(' ')}`}
              width={1.1}
            />
          ))}
          {shown !== null && !done ? (
            <Circle
              cx={lamps.at[shown]![0]}
              cy={lamps.at[shown]![1]}
              r={13}
              fill="none"
              stroke={festive.turmeric}
              strokeWidth={1}
            />
          ) : null}
        </Svg>
        {lamps.at.map(([x, y], i) => (
          <Lamp
            key={i}
            on={((lit >> i) & 1) === 1}
            size={picture}
            x={(x / 100) * side}
            y={(y / 100) * side}
            label={t('play.lamps.lamp', {
              number: i + 1,
              joined: lamps.lines
                .flatMap(([a, b]) => (a === i ? [b + 1] : b === i ? [a + 1] : []))
                .join(', '),
            })}
            state={(lit >> i) & 1 ? t('play.lamps.lit') : t('play.lamps.out')}
            disabled={done}
            onPress={() => {
              tick();
              setShown(null);
              move((now) => touch(lamps, now, i));
            }}
          />
        ))}
      </View>
    </Table>
  );
}

function Lamp({
  on,
  size,
  x,
  y,
  label,
  state,
  disabled,
  onPress,
}: {
  on: boolean;
  size: number;
  x: number;
  y: number;
  label: string;
  state: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const calm = useReducedMotion();
  const light = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    light.value = calm ? (on ? 1 : 0) : withTiming(on ? 1 : 0, { duration: on ? 260 : 140 });
  }, [calm, light, on]);
  const glow = useAnimatedStyle(() => ({ opacity: light.value }));
  const reach = size * 0.56;
  return (
    <>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: x - size / 2, top: y - size / 2 }}
      >
        <Image source={PLAY.lampOff} style={{ width: size, height: size }} accessible={false} />
        <Animated.View style={[StyleSheet.absoluteFill, glow]}>
          <Image source={PLAY.lampOn} style={{ width: size, height: size }} accessible={false} />
        </Animated.View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: state }}
        disabled={disabled}
        onPress={onPress}
        style={{
          position: 'absolute',
          left: x - reach / 2,
          top: y - reach / 2,
          width: reach,
          height: reach,
        }}
      />
    </>
  );
}
