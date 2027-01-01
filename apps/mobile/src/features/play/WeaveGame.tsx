import { festive, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { PLAY } from './pictures';
import { type GameProps, Table, tick, useDone, useMoves } from './Table';
import { type Cloth, column, flip, groups, met, same, THREADS, weaveOf } from './weave';

const LINES = Array.from({ length: THREADS }, (_, i) => i);

/** A motif in gold thread on silk, found from the numbers beside its rows and columns. */
export function WeaveGame({ day, size, onDone }: GameProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const goal = useMemo(() => weaveOf(day), [day]);
  const { now, count, move, back, restart } = useMoves<Cloth>(goal.map(() => 0));
  const done = same(now, goal);
  useDone(done, onDone);
  const room = Math.min(size, 420);
  const edge = 52;
  const cell = Math.floor((room - edge) / THREADS);
  const board = cell * THREADS;

  // One text for each number: they must never run into a second line.
  const numbers = (line: number, met: boolean, across: boolean) => (
    <View
      style={{
        flexDirection: across ? 'row' : 'column',
        alignItems: 'center',
        justifyContent: 'center',
        columnGap: 6,
        opacity: met ? 0.65 : 1,
      }}
    >
      {groups(line).map((n, i) => (
        <Text
          key={i}
          variant="label"
          maxFontSizeMultiplier={1.2}
          style={{ color: met ? festive.turmeric : festive.cream }}
        >
          {n}
        </Text>
      ))}
    </View>
  );

  return (
    <Table
      ground={PLAY.wood}
      done={done ? t('play.weave.done') : null}
      say={done ? t('play.weave.cloth') : t('play.weave.how')}
      actions={
        done
          ? [{ label: t('play.again'), onPress: restart }]
          : [
              { label: t('play.undo'), onPress: back, disabled: count === 0 },
              {
                label: t('play.hint'),
                onPress: () =>
                  move((cloth) => {
                    const y = cloth.findIndex((row, i) => row !== goal[i]);
                    const x = LINES.find((i) => ((cloth[y]! ^ goal[y]!) >> i) & 1)!;
                    return flip(cloth, x, y);
                  }),
              },
            ]
      }
    >
      {done ? (
        <Saree cloth={goal} side={board} />
      ) : (
        <View style={{ width: edge + board }}>
          <View style={{ flexDirection: 'row', paddingLeft: edge, paddingBottom: theme.space[1] }}>
            {LINES.map((x) => (
              <View
                key={x}
                accessible
                accessibilityLabel={t('play.weave.column', {
                  number: x + 1,
                  groups: groups(column(goal, x)).join(', '),
                })}
                style={{ width: cell, minHeight: 48, justifyContent: 'flex-end' }}
              >
                {numbers(column(goal, x), met(column(now, x), column(goal, x)), false)}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row' }}>
            <View style={{ width: edge }}>
              {LINES.map((y) => (
                <View
                  key={y}
                  accessible
                  accessibilityLabel={t('play.weave.row', {
                    number: y + 1,
                    groups: groups(goal[y]!).join(', '),
                  })}
                  style={{ height: cell, justifyContent: 'center', paddingRight: theme.space[1] }}
                >
                  {numbers(goal[y]!, met(now[y]!, goal[y]!), true)}
                </View>
              ))}
            </View>
            <Silk side={board}>
              {LINES.flatMap((y) =>
                LINES.map((x) => {
                  const gold = ((now[y]! >> x) & 1) === 1;
                  return (
                    <Pressable
                      key={`${x}${y}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('play.weave.cell', { row: y + 1, column: x + 1 })}
                      accessibilityState={{ selected: gold }}
                      onPress={() => {
                        tick();
                        move((cloth) => flip(cloth, x, y));
                      }}
                      style={{
                        position: 'absolute',
                        left: x * cell,
                        top: y * cell,
                        width: cell,
                        height: cell,
                        borderWidth: StyleSheet.hairlineWidth,
                        borderColor: `${festive.cream}47`,
                      }}
                    >
                      {gold ? (
                        <Image source={PLAY.zari} style={{ flex: 1 }} accessible={false} />
                      ) : null}
                    </Pressable>
                  );
                }),
              )}
            </Silk>
          </View>
        </View>
      )}
    </Table>
  );
}

function Silk({ side, children }: { side: number; children: ReactNode }) {
  return (
    <View
      style={{ width: side, height: side, overflow: 'hidden', backgroundColor: festive.kumkumDeep }}
    >
      <Image source={PLAY.silk} style={StyleSheet.absoluteFill} accessible={false} />
      {children}
    </View>
  );
}

const ACROSS = 6;

/**
 * The finished motif as small as weavers set it: in rows, each half a step beside the one above,
 * over a gold border with a row of temple points.
 */
function Saree({ cloth, side }: { cloth: Cloth; side: number }) {
  const gold = useMemo(() => {
    const step = 100 / ACROSS;
    const cell = (step * 0.56) / THREADS;
    const spot = (x0: number, y0: number) =>
      cloth
        .flatMap((row, y) =>
          LINES.filter((x) => (row >> x) & 1).map(
            (x) => `M${x0 + x * cell} ${y0 + y * cell}h${cell}v${cell}h${-cell}z`,
          ),
        )
        .join('');
    const rows = [0, 1, 2, 3, 4].map((r) =>
      Array.from({ length: ACROSS + 1 }, (_, i) =>
        spot((i - (r % 2 ? 0.5 : 0) + 0.22) * step, (r + 0.2) * 14.6),
      ).join(''),
    );
    const points = Array.from({ length: 20 }, (_, i) => `M${i * 5} 79l2.5 -4.6l2.5 4.6z`).join('');
    return `${rows.join('')}${points}M0 80.4h100v1.4h-100zM0 83.4h100v13h-100zM0 98h100v1.2h-100z`;
  }, [cloth]);
  return (
    <View
      style={{ width: side, height: side, overflow: 'hidden', backgroundColor: festive.kumkumDeep }}
    >
      <Svg width={side} height={side} viewBox="0 0 100 100">
        <Path d={gold} fill={festive.turmeric} />
      </Svg>
      {/* The threads run over the gold as well: it is woven in, not printed on. */}
      <Image source={PLAY.silk} style={StyleSheet.absoluteFill} accessible={false} />
    </View>
  );
}
