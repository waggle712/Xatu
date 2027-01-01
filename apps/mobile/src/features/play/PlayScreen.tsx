import { Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Check } from 'lucide-react-native';
import { type ComponentType, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, useWindowDimensions, View } from 'react-native';
import { SimplePage } from '../../components/SimplePage';
import { LoadingState } from '../../components/States';
import { Block, Press, SectionTitle } from '../../components/varor';
import { track } from '../../lib/analytics';
import { shortDate } from '../../lib/dates';
import { useSession } from '../../store/session';
import { useFeed } from '../discovery/api';
import { TileGrid } from '../discovery/ProductTile';
import { useBuyerLocation } from '../discovery/useBuyerLocation';
import { Rail } from '../discovery/visuals';
import { todayInIndia } from '../season/calendar';
import { DyeGame } from './DyeGame';
import { GarlandGame } from './GarlandGame';
import { KolamGame } from './KolamGame';
import { LampsGame } from './LampsGame';
import { CARD } from './pictures';
import { rememberDay, usePlayedDays } from './played';
import { ShellsGame } from './ShellsGame';
import type { GameProps } from './Table';
import { WeaveGame } from './WeaveGame';
import { dayAfter, type Game, gameOf, lastWeek } from './week';
import { onWheel, WheelGame } from './WheelGame';

const BOARDS: Record<Game, ComponentType<GameProps>> = {
  kolam: KolamGame,
  lamps: LampsGame,
  shells: ShellsGame,
  dye: DyeGame,
  garland: GarlandGame,
  weave: WeaveGame,
  wheel: WheelGame,
};

/** The game of a day: today's, or one of the six before it. */
export function PlayScreen({ asked }: { asked?: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  // A page that stays open over midnight keeps its game.
  const [today] = useState(todayInIndia);
  const week = lastWeek(today);
  const [day, setDay] = useState(asked && week.includes(asked) ? asked : today);
  const [finished, setFinished] = useState<string | null>(null);
  const game = gameOf(day);
  const Board = BOARDS[game];
  const played = usePlayedDays();
  const location = useBuyerLocation();
  const feed = useFeed(location.point, null);
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  // What was on the wheel comes first among the products shown at the end.
  const first = game === 'wheel' ? onWheel(day, items) : null;
  const shown = first ? [first, ...items.filter((i) => i.id !== first.id)] : items;

  useEffect(() => track('play_started', { game }), [day, game]);
  const onDone = useCallback(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    AccessibilityInfo.announceForAccessibility(t(`play.${game}.done`));
    track('play_finished', { game });
    setFinished(day);
    void rememberDay(day);
  }, [day, game, t]);

  return (
    <SimplePage title={t(`play.${game}.title`)} flush>
      {game === 'wheel' && feed.isPending ? (
        <LoadingState />
      ) : (
        <Board key={day} day={day} size={contentWidth} items={items} onDone={onDone} />
      )}
      {finished === day && items.length > 0 ? (
        <Block>
          <SectionTitle title={t('play.made')} />
          <TileGrid items={shown.slice(0, 6)} width={contentWidth} source="feed" dense />
        </Block>
      ) : null}
      <Block style={{ paddingHorizontal: 0 }}>
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <SectionTitle title={t('play.week')} subtitle={t('play.weekBody')} />
        </View>
        <Rail>
          {week.map((d) => (
            <DayCard
              key={d}
              day={d}
              open={d === day}
              done={played.includes(d)}
              onPress={() => setDay(d)}
            />
          ))}
        </Rail>
        <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[1] }}>
          <Text>{t('play.tomorrow', { game: t(`play.${gameOf(dayAfter(today))}.title`) })}</Text>
          {played.length > 0 ? (
            <Text color="inkMuted">{t('play.count', { count: played.length })}</Text>
          ) : null}
        </View>
      </Block>
    </SimplePage>
  );
}

function DayCard({
  day,
  open,
  done,
  onPress,
}: {
  day: string;
  open: boolean;
  done: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const date = shortDate(
    day,
    useSession((s) => s.language),
  );
  // Wider with larger text, so that no name is broken inside a word.
  const { fontScale } = useWindowDimensions();
  const game = gameOf(day);
  const title = t(`play.${game}.title`);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${date}, ${title}${done ? `, ${t('play.finished')}` : ''}`}
      accessibilityState={{ selected: open }}
      onPress={onPress}
      style={{ width: 112 * Math.min(1.8, Math.max(1, fontScale)), gap: theme.space[1] }}
    >
      <View
        style={{
          borderRadius: theme.radius.md,
          borderWidth: 3,
          borderColor: open ? theme.colors.brand : theme.colors.surface,
          overflow: 'hidden',
        }}
      >
        <Image
          source={CARD[game]}
          style={{ width: '100%', aspectRatio: 1.25 }}
          contentFit="cover"
          accessible={false}
        />
        {done ? (
          <View
            style={{
              position: 'absolute',
              right: 6,
              top: 6,
              padding: 4,
              borderRadius: 12,
              backgroundColor: theme.colors.plum,
            }}
          >
            <Check size={16} color={theme.colors.onPlum} strokeWidth={3} />
          </View>
        ) : null}
      </View>
      <Text variant="label">{date}</Text>
      <Text variant="caption" color="inkMuted">
        {title}
      </Text>
    </Press>
  );
}
