import { type FeedItem, formatPaise } from '@xatu/shared';
import { festive } from '@xatu/ui';
import { Image } from 'expo-image';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { XImage } from '../../components/XImage';
import { PHOTO } from '../season/pictures';
import { type GameProps, Table, tick, useDone, useMoves } from './Table';
import { dayNumber, dice } from './week';
import { isWhole, nextRing, NOTCHES, RINGS, turn, type Turned, wheelOf } from './wheel';

const NAMES = ['outer', 'middle', 'inner'] as const;

/** The product whose photo is on the wheel that day; null with no photos around. */
export function onWheel(day: string, items: readonly FeedItem[]): FeedItem | null {
  const shown = items.filter((i) => i.photo);
  return shown.length ? shown[dice(dayNumber(day))(shown.length)]! : null;
}

/** A photo of something made nearby, cut into rings that have been turned on the wheel. */
export function WheelGame({ day, size, items, onDone }: GameProps) {
  const { t } = useTranslation();
  const wheel = useMemo(() => wheelOf(day), [day]);
  // One product for the whole game, however often the list behind it loads again.
  const [item] = useState(() => onWheel(day, items));
  const { now, count, move, back, restart } = useMoves<Turned>(wheel.start);
  const [shown, setShown] = useState<number | null>(null);
  const done = isWhole(now);
  useDone(done, onDone);
  const side = Math.min(size, 380);

  return (
    <Table
      done={done ? t('play.wheel.done') : null}
      say={
        done
          ? item
            ? t('play.wheel.what', {
                title: item.title,
                maker: item.maker.businessName,
                price: formatPaise(item.fromPricePaise),
              })
            : t('play.wheel.touches', { count })
          : count > 0
            ? t('play.wheel.touches', { count })
            : t('play.wheel.how')
      }
      next={shown === null ? null : t(`play.wheel.${NAMES[shown]!}`)}
      actions={
        done
          ? [{ label: t('play.again'), onPress: restart }]
          : [
              { label: t('play.undo'), onPress: back, disabled: count === 0 },
              { label: t('play.hint'), onPress: () => setShown(nextRing(wheel, now)) },
            ]
      }
    >
      <View style={{ width: side, height: side }}>
        {NAMES.map((name, ring) => {
          const across = side * (1 - ring / RINGS);
          return (
            <RingPicture
              key={name}
              turned={now[ring]!}
              side={side}
              across={across}
              label={t(`play.wheel.${name}`)}
              state={t('play.wheel.off', { count: now[ring] })}
              marked={shown === ring && !done}
              disabled={done}
              onPress={() => {
                tick();
                setShown(null);
                move((at) => turn(at, wheel.moves[ring]!));
              }}
            >
              {item ? (
                <XImage
                  image={item.photo}
                  aspectRatio={1}
                  borderRadius={0}
                  accessibilityLabel=""
                  style={{ width: side }}
                />
              ) : (
                <Image
                  source={PHOTO.tamil_new_year}
                  style={{ width: side, height: side }}
                  accessible={false}
                />
              )}
            </RingPicture>
          );
        })}
      </View>
    </Table>
  );
}

function RingPicture({
  turned,
  side,
  across,
  label,
  state,
  marked,
  disabled,
  onPress,
  children,
}: {
  turned: number;
  side: number;
  across: number;
  label: string;
  state: string;
  marked: boolean;
  disabled: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const calm = useReducedMotion();
  // Always on by the shorter way round, never back through the whole circle.
  const angle = useSharedValue((turned * 360) / NOTCHES);
  const [aim, setAim] = useState(turned);
  const step = (((turned - aim) % NOTCHES) + NOTCHES + NOTCHES / 2) % NOTCHES;
  if (step !== NOTCHES / 2) setAim(aim + step - NOTCHES / 2);
  useEffect(() => {
    const to = (aim * 360) / NOTCHES;
    angle.value = calm ? to : withTiming(to, { duration: 320, easing: Easing.out(Easing.cubic) });
  }, [aim, angle, calm]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
  const inset = (side - across) / 2;
  const line = disabled ? 0 : marked ? 4 : 1.5;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={{ text: state }}
      disabled={disabled}
      onPress={onPress}
      style={{
        position: 'absolute',
        left: inset,
        top: inset,
        width: across,
        height: across,
        borderRadius: across / 2,
        overflow: 'hidden',
      }}
    >
      <Animated.View style={[{ width: across, height: across }, spin]}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', left: -inset, top: -inset }}
        >
          {children}
        </View>
      </Animated.View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          width: across,
          height: across,
          borderRadius: across / 2,
          borderWidth: line,
          borderColor: marked ? festive.turmeric : festive.cream,
        }}
      />
    </Pressable>
  );
}
