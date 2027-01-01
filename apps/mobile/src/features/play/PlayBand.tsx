import type { FeedItem } from '@xatu/shared';
import { festive, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { type ReactNode, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { Press } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { todayInIndia } from '../season/calendar';
import { kolamOf } from './kolam';
import { KolamPicture } from './KolamScreen';
import { makePairs } from './pairs';
import { useKolamDays } from './played';

const PICTURE = 104;
/** From this width on the words stand beside the picture. */
const WIDE = 260;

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
          minHeight: wide ? undefined : 196,
          flexDirection: wide ? 'row' : 'column',
          alignItems: wide ? 'center' : 'stretch',
          gap: wide ? theme.space[4] : theme.space[3],
          padding: theme.space[3],
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.plum,
        }}
      >
        <View style={{ height: PICTURE, alignItems: 'center', justifyContent: 'center' }}>
          {picture}
        </View>
        <View style={{ gap: 2, flex: wide ? 1 : undefined }}>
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

/** Today's kolam: plain until it is drawn, in colour afterwards. */
export function KolamCard({ width }: { width: number }) {
  const { t } = useTranslation();
  const day = todayInIndia();
  const kolam = useMemo(() => kolamOf(day), [day]);
  const done = useKolamDays().includes(day);
  return (
    <PlayCard
      title={t('play.kolam.title')}
      body={done ? t('play.kolam.cardDone') : t('play.kolam.card')}
      picture={<KolamPicture kolam={kolam} size={PICTURE} plain={!done} />}
      width={width}
      onPress={() => router.push('/play/kolam' as never)}
    />
  );
}

/** Two real products that lie over each other like cards; not there with too little on sale. */
function PickCard({ items, width }: { items: readonly FeedItem[]; width: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const pair = useMemo(() => makePairs(items, 1)[0], [items]);
  if (!pair) return null;
  return (
    <PlayCard
      title={t('play.pick.title')}
      body={t('play.pick.card')}
      picture={
        <View style={{ flexDirection: 'row' }}>
          {pair.map((item, i) => (
            <View
              key={item.id}
              style={{
                width: 72,
                height: 90,
                marginLeft: i ? -12 : 0,
                borderRadius: theme.radius.md,
                borderWidth: 3,
                borderColor: festive.cream,
                overflow: 'hidden',
                transform: [{ rotate: i ? '7deg' : '-7deg' }],
              }}
            >
              <XImage
                image={item.photo}
                aspectRatio={66 / 84}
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

/** Both games next to each other, or under each other for large text. */
export function PlayCards({ items, width }: { items: readonly FeedItem[]; width: number }) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const both = makePairs(items, 1).length > 0;
  const stacked = !both || fontScale >= 1.4;
  const each = stacked ? width : Math.floor((width - theme.space[3]) / 2);
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.space[3] }}>
      <KolamCard width={each} />
      <PickCard items={items} width={each} />
    </View>
  );
}
