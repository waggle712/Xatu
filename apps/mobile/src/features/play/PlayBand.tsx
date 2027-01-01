import type { FeedItem } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { Press } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { todayInIndia } from '../season/calendar';
import { makePairs } from './pairs';
import { CARD } from './pictures';
import { usePlayedDays } from './played';
import { gameOf } from './week';

/** From this width on the words stand beside the picture. */
const WIDE = 260;

/** A card whose picture is the game itself; its words stand on the brand's green. */
function PlayCard({
  title,
  body,
  picture,
  width,
  onPress,
}: {
  title: string;
  body: string;
  picture: ReactNode;
  width: number;
  onPress: () => void;
}) {
  const theme = useTheme();
  const wide = width >= WIDE;
  return (
    <View style={{ width }}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${body}`}
        onPress={onPress}
        style={{
          flexGrow: 1,
          flexDirection: wide ? 'row' : 'column',
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
          backgroundColor: theme.colors.plum,
        }}
      >
        <View style={{ width: wide ? '44%' : '100%', minHeight: wide ? 132 : undefined }}>
          {picture}
        </View>
        <View
          style={{
            flex: wide ? 1 : undefined,
            justifyContent: 'center',
            gap: 2,
            padding: theme.space[3],
          }}
        >
          <Text variant="heading" color="onPlum">
            {title}
          </Text>
          <Text variant="label" weight={400} color="onPlum">
            {body}
          </Text>
        </View>
      </Press>
    </View>
  );
}

/** The game of the day. */
export function TodayCard({ width }: { width: number }) {
  const { t } = useTranslation();
  const day = todayInIndia();
  const game = gameOf(day);
  const done = usePlayedDays().includes(day);
  return (
    <PlayCard
      title={t(`play.${game}.title`)}
      body={done ? t('play.cardDone') : t(`play.${game}.card`)}
      picture={
        <Image
          source={CARD[game]}
          contentFit="cover"
          accessible={false}
          style={width >= WIDE ? { flex: 1 } : { width: '100%', aspectRatio: 1.25 }}
        />
      }
      width={width}
      onPress={() => router.push(`/play/${day}` as never)}
    />
  );
}

/** Two real products side by side; not there with too little on sale. */
function PickCard({ items, width }: { items: readonly FeedItem[]; width: number }) {
  const { t } = useTranslation();
  const pair = useMemo(() => makePairs(items, 1)[0], [items]);
  if (!pair) return null;
  const wide = width >= WIDE;
  return (
    <PlayCard
      title={t('play.pick.title')}
      body={t('play.pick.card')}
      picture={
        <View
          style={{
            flexDirection: 'row',
            gap: 2,
            overflow: 'hidden',
            ...(wide ? { flex: 1 } : { aspectRatio: 1.25 }),
          }}
        >
          {pair.map((item) => (
            <View key={item.id} style={{ flex: 1 }}>
              <XImage
                image={item.photo}
                // A little taller than its place, which cuts both to the height of the card beside it.
                aspectRatio={wide ? 0.5 : 0.6}
                borderRadius={0}
                accessibilityLabel=""
              />
            </View>
          ))}
        </View>
      }
      width={width}
      onPress={() => router.push('/play/pick' as never)}
    />
  );
}

/** Both next to each other, or under each other for large text. */
export function PlayCards({ items, width }: { items: readonly FeedItem[]; width: number }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const both = makePairs(items, 1).length > 0;
  const stacked = !both || fontScale >= 1.4;
  const each = stacked ? width : Math.floor((width - theme.space[3]) / 2);
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.space[3] }}>
      <TodayCard width={each} />
      <PickCard items={items} width={each} />
    </View>
  );
}
