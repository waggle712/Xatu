import type { FeedItem } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { Block } from '../../components/varor';
import { PLAY } from './pictures';

/** What every game gets from its page. */
export interface GameProps {
  day: string;
  /** Room for the board, side to side. */
  size: number;
  /** What is on sale nearby, for games that are about a product. */
  items: readonly FeedItem[];
  onDone: () => void;
}

interface Action {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}

/** The ground a game is played on, what it says, and its buttons. */
export function Table({
  children,
  done,
  ground = PLAY.earth,
  say,
  next,
  below,
  actions,
}: {
  children: ReactNode;
  /** The words for a finished game; null while it is being played. */
  done: string | null;
  /** What the board lies on; the floor in front of a house unless it says otherwise. */
  ground?: number;
  say: string;
  /** What help has marked on the board, by its name. */
  next?: string | null;
  /** More to read for this game, between the words and the buttons. */
  below?: ReactNode;
  actions: readonly Action[];
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <>
      <View style={{ alignItems: 'center', paddingVertical: theme.space[6] }}>
        <Image
          source={ground}
          contentFit="cover"
          accessible={false}
          style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.plum }]}
        />
        {children}
      </View>
      <Block>
        <View style={{ gap: theme.space[1], minHeight: 48 }} accessibilityLiveRegion="polite">
          {done ? <Text variant="title">{done}</Text> : null}
          <Text>{next && !done ? t('play.try', { name: next }) : say}</Text>
        </View>
        {below}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
          {actions.map((a) => (
            <Button
              key={a.label}
              variant={a.primary ? 'primary' : 'secondary'}
              label={a.label}
              disabled={a.disabled}
              onPress={a.onPress}
            />
          ))}
        </View>
      </Block>
    </>
  );
}

export const tick = () => void Haptics.selectionAsync().catch(() => undefined);

/** Tells the page once that the game is finished; playing it again does not count twice. */
export function useDone(done: boolean, onDone: () => void) {
  useEffect(() => {
    if (done) onDone();
  }, [done, onDone]);
}

/** What was there before each move, so that moves can be taken back. */
export function useMoves<T>(start: T) {
  const [moves, setMoves] = useState<readonly T[]>([start]);
  return {
    now: moves.at(-1)!,
    count: moves.length - 1,
    move: useCallback((to: (now: T) => T) => setMoves((m) => [...m, to(m.at(-1)!)]), []),
    back: useCallback(() => setMoves((m) => (m.length > 1 ? m.slice(0, -1) : m)), []),
    restart: useCallback(() => setMoves((m) => m.slice(0, 1)), []),
  };
}
