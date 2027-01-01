import { festive, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { colourOf, DYES, dyeOf, MEASURES, type Recipe, right } from './dye';
import { BOWL, PLAY } from './pictures';
import { type GameProps, Table, tick, useDone } from './Table';

const NONE: Recipe = DYES.map(() => 0);
const SEEN_DIPS = 4;

/** Cotton dipped in plant dyes: find the five measures that give the colour of the cloth. */
export function DyeGame({ day, size, onDone }: GameProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const cloth = dyeOf(day);
  const [vat, setVat] = useState<Recipe>(NONE);
  const [dips, setDips] = useState<readonly Recipe[]>([]);
  const [told, setTold] = useState(0);
  const last = dips.at(-1);
  const done = last !== undefined && right(last, cloth) === MEASURES;
  useDone(done, onDone);
  const filled = vat.reduce((a, b) => a + b, 0);
  const width = Math.min(size, 420);
  const half = (width - theme.space[3]) / 2;
  const quarter = (width - theme.space[3] * 3) / 4;
  const bowl = Math.min(84, quarter);
  // Large text: two bowls in a row, so that no name is broken inside a word.
  const cell = useWindowDimensions().fontScale > 1.15 ? half : quarter;
  const names = DYES.map((d) => t(`play.dye.${d}`));
  const words = (r: Recipe) => r.flatMap((n, i) => (n > 0 ? [`${names[i]} ${n}`] : [])).join(', ');

  return (
    <Table
      done={done ? t('play.dye.done') : null}
      say={
        done
          ? t('play.dye.dips', { count: dips.length })
          : last
            ? t('play.dye.right', { count: right(last, cloth), total: MEASURES })
            : t('play.dye.how')
      }
      below={
        told > 0 || dips.length > 0 ? (
          <View style={{ gap: theme.space[2] }}>
            {!done && told > 0
              ? DYES.slice(0, told).map((d, i) => (
                  <Text key={d} variant="label">
                    {t('play.dye.told', { dye: names[i], count: cloth[i] })}
                  </Text>
                ))
              : null}
            {dips
              .slice(-SEEN_DIPS)
              .reverse()
              .map((dip, i) => (
                <View
                  key={dips.length - i}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
                >
                  <Cloth colour={dip} width={56} height={36} />
                  <Text variant="label" weight={400} style={{ flex: 1 }}>
                    {words(dip)}
                  </Text>
                  <Text variant="label">{`${right(dip, cloth)}/${MEASURES}`}</Text>
                </View>
              ))}
          </View>
        ) : undefined
      }
      actions={
        done
          ? [
              {
                label: t('play.again'),
                onPress: () => {
                  setVat(NONE);
                  setDips([]);
                  setTold(0);
                },
              },
            ]
          : [
              {
                label: t('play.dye.dip'),
                primary: true,
                disabled: filled < MEASURES,
                onPress: () => {
                  tick();
                  setDips((d) => [...d, vat]);
                },
              },
              {
                label: t('play.dye.empty'),
                disabled: filled === 0,
                onPress: () => setVat(NONE),
              },
              {
                label: t('play.hint'),
                disabled: told >= DYES.length - 1,
                onPress: () => setTold((n) => n + 1),
              },
            ]
      }
    >
      <View style={{ width, gap: theme.space[4] }}>
        <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
          <View style={{ width: half, gap: theme.space[1] }}>
            <Cloth colour={cloth} width={half} height={half * 0.66} />
            <Text variant="label" style={{ color: festive.cream }}>
              {t('play.dye.target')}
            </Text>
          </View>
          <View style={{ width: half, gap: theme.space[1] }}>
            <Cloth colour={last ?? NONE} width={half} height={half * 0.66} />
            <Text variant="label" style={{ color: festive.cream }}>
              {last ? t('play.dye.yours') : t('play.dye.plain')}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space[3] }}>
          {DYES.map((d, i) => (
            <View key={d} style={{ width: cell, alignItems: 'center' }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('play.dye.add', { dye: names[i] })}
                accessibilityValue={{ text: String(vat[i]) }}
                disabled={done || filled === MEASURES}
                onPress={() => {
                  tick();
                  setVat((v) => v.map((n, j) => (j === i ? n + 1 : n)));
                }}
              >
                <Image
                  source={BOWL[d]}
                  accessible={false}
                  style={{ width: bowl, height: (bowl * 226) / 240 }}
                />
              </Pressable>
              <Text variant="label" style={{ color: festive.cream, textAlign: 'center' }}>
                {names[i]}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('play.dye.remove', { dye: names[i] })}
                disabled={done || vat[i] === 0}
                onPress={() => {
                  tick();
                  setVat((v) => v.map((n, j) => (j === i ? n - 1 : n)));
                }}
                style={{ height: 48, width: bowl, alignItems: 'center', justifyContent: 'center' }}
              >
                <View style={{ flexDirection: 'row', gap: 3, minHeight: 11 }}>
                  {Array.from({ length: vat[i]! }, (_, k) => (
                    <View
                      key={k}
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: 6,
                        backgroundColor: festive.cream,
                      }}
                    />
                  ))}
                </View>
              </Pressable>
            </View>
          ))}
        </View>
      </View>
    </Table>
  );
}

/** A piece of cotton in the colour of a recipe; plain while nothing is in it. */
export function Cloth({
  colour,
  width,
  height,
}: {
  colour: Recipe;
  width: number;
  height: number;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        width,
        height,
        borderRadius: theme.radius.sm,
        overflow: 'hidden',
        backgroundColor: colour.some(Boolean)
          ? `rgb(${colourOf(colour).join(', ')})`
          : festive.cream,
      }}
    >
      <Image
        source={PLAY.cloth}
        contentFit="cover"
        accessible={false}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
