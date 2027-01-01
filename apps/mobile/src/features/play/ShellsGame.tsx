import { festive, Text } from '@xatu/ui';
import { Image } from 'expo-image';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { PLAY } from './pictures';
import { best, type Board, CUPS, shellsOf, sow, type Step, TURNS } from './shells';
import { type GameProps, Table, tick, useDone, useMoves } from './Table';

/** One seed after the other, slow enough to follow; a long turn goes faster, to stay near 4 seconds. */
const pace = (steps: number) => Math.min(130, Math.max(40, 4000 / steps));
/** The board in its picture: 1092 by 450, cups 132 wide. */
const RATIO = 450 / 1092;
const place = (cup: number) => {
  const near = cup < 7;
  const column = near ? cup : 13 - cup;
  return { x: 0.5 + (column - 3) * 0.1325, y: near ? 0.695 : 0.255 };
};
/** Seeds lie in a cup as they fall: round the middle, each a little further out. */
const SEEDS = Array.from({ length: 12 }, (_, i) => {
  const r = 0.3 * Math.sqrt((i + 0.4) / 12);
  return [Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r] as const;
});

/** Pallanguzhi on a wooden board: three turns to win enough seeds. */
export function ShellsGame({ day, size, onDone }: GameProps) {
  const { t } = useTranslation();
  const calm = useReducedMotion();
  const game = useMemo(() => shellsOf(day), [day]);
  const { now, count, move, back, restart } = useMoves<Board>({ cups: game.cups, won: 0 });
  const [running, setRunning] = useState<{ steps: Step[]; at: number; since: number } | null>(null);
  const [shown, setShown] = useState<number | null>(null);
  const step = running?.steps[running.at];
  const seen = step ?? now;
  const left = TURNS - count;
  const done = !running && now.won >= game.goal;
  useDone(done, onDone);

  useEffect(() => {
    if (!running) return;
    const last = running.at === running.steps.length - 1;
    const wait = pace(running.steps.length);
    const timer = setTimeout(
      () => {
        if (last) {
          const { cups, won } = running.steps.at(-1)!;
          move(() => ({ cups, won }));
          setRunning(null);
        } else {
          // By the clock: a slow phone leaves seeds out instead of taking longer.
          const due = Math.floor((Date.now() - running.since) / wait);
          const at = Math.min(running.steps.length - 1, Math.max(running.at + 1, due));
          setRunning({ ...running, at });
        }
      },
      last ? 400 : wait,
    );
    return () => clearTimeout(timer);
  }, [move, running]);

  const play = (cup: number) => {
    const steps = sow(now, cup);
    if (steps.length === 0) return;
    tick();
    setShown(null);
    setRunning({ steps, at: calm ? steps.length - 1 : 0, since: Date.now() });
  };

  const width = Math.min(size, 560);
  const cup = (width * 132) / 1092;
  const seed = cup * 0.34;
  const numbers = (cups: readonly number[]) => (
    <View style={{ width, height: 28 }}>
      {cups.map((i) => (
        <Text
          key={i}
          variant="label"
          importantForAccessibility="no"
          maxFontSizeMultiplier={1.4}
          style={{
            position: 'absolute',
            left: place(i).x * width - cup / 2,
            width: cup,
            textAlign: 'center',
            color: festive.cream,
          }}
        >
          {seen.cups[i]}
        </Text>
      ))}
    </View>
  );

  return (
    <Table
      done={done ? t('play.shells.done', { count: now.won }) : null}
      say={
        count === 0 && !running
          ? t('play.shells.how', { goal: game.goal })
          : [
              t(done ? 'play.shells.total' : 'play.shells.won', { won: seen.won, goal: game.goal }),
              ...(done || running
                ? []
                : left > 0
                  ? [t('play.shells.left', { count: left })]
                  : [t('play.shells.short', { count: game.goal - now.won })]),
            ].join(' ')
      }
      next={shown === null ? null : t('play.shells.name', { number: shown + 1 })}
      actions={
        done
          ? [{ label: t('play.again'), onPress: restart }]
          : [
              { label: t('play.undo'), onPress: back, disabled: count === 0 || running !== null },
              {
                label: t('play.hint'),
                disabled: running !== null,
                onPress: () => {
                  // Too little can still be won from here: from the turn on where enough could be.
                  if (best(now, left).won < game.goal) {
                    restart();
                    setShown(best({ cups: game.cups, won: 0 }, TURNS).cup);
                  } else {
                    setShown(best(now, left).cup);
                  }
                },
              },
            ]
      }
    >
      {numbers([13, 12, 11, 10, 9, 8, 7])}
      <View style={{ width, height: width * RATIO }}>
        <Image
          source={PLAY.board}
          style={{ width, height: width * RATIO }}
          contentFit="fill"
          accessible={false}
        />
        {Array.from({ length: CUPS }, (_, i) => {
          const { x, y } = place(i);
          const mine = i < 7;
          const active = step?.cup === i || shown === i;
          return (
            <Pressable
              key={i}
              accessibilityRole={mine ? 'button' : 'text'}
              accessibilityLabel={t(mine ? 'play.shells.mine' : 'play.shells.far', {
                number: mine ? i + 1 : i - 6,
                count: seen.cups[i],
              })}
              disabled={!mine || done || running !== null || left === 0 || seen.cups[i] === 0}
              onPress={() => play(i)}
              hitSlop={{ top: 4, bottom: 20 }}
              style={{
                position: 'absolute',
                left: x * width - cup / 2,
                top: y * width * RATIO - cup / 2,
                width: cup,
                height: cup,
                borderRadius: cup / 2,
                borderWidth: active ? 2.5 : 0,
                borderColor: festive.turmeric,
              }}
            >
              {SEEDS.slice(0, seen.cups[i]).map(([dx, dy], s) => (
                <Image
                  key={s}
                  source={PLAY.seed}
                  accessible={false}
                  style={{
                    position: 'absolute',
                    left: cup * (0.5 + dx) - seed / 2 - (active ? 2.5 : 0),
                    top: cup * (0.54 + dy) - seed / 2 - (active ? 2.5 : 0),
                    width: seed,
                    height: seed,
                  }}
                />
              ))}
            </Pressable>
          );
        })}
      </View>
      {numbers([0, 1, 2, 3, 4, 5, 6])}
    </Table>
  );
}
