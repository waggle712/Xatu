import type { FeedItem } from '@xatu/shared';
import { formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SimplePage } from '../../components/SimplePage';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { Block, Press, SectionTitle } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { track } from '../../lib/analytics';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { useFeed } from '../discovery/api';
import { TileGrid } from '../discovery/ProductTile';
import { useBuyerLocation } from '../discovery/useBuyerLocation';
import { MakerRow } from '../discovery/visuals';
import { favouriteMaker, makePairs } from './pairs';

/** How long the chosen one is seen before the next two come. */
const SEEN_MS = 420;

/**
 * Two real products from nearby at a time: which one do you like? At the end everything that was
 * chosen stands together, each one tap from its page, its heart and its maker.
 */
export function PickScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const contentWidth = Math.min(width, 720) - theme.space[4] * 2;
  const location = useBuyerLocation();
  const feed = useFeed(location.point, null);
  const items = useMemo(() => feed.data?.pages.flatMap((p) => p.items) ?? [], [feed.data]);
  const makers = feed.data?.pages[0]?.makers ?? [];
  const [seed, setSeed] = useState(() => Math.floor(Date.now() / 1000));
  // The pairs of one game stay as they are while the list behind them loads again.
  const [game, setGame] = useState<{ seed: number; pairs: ReturnType<typeof makePairs> } | null>(
    null,
  );
  if (items.length > 0 && game?.seed !== seed) setGame({ seed, pairs: makePairs(items, seed) });
  const pairs = game?.pairs ?? [];
  const [picks, setPicks] = useState<FeedItem[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const over = pairs.length > 0 && picks.length === pairs.length;
  useEffect(() => track('play_started', { game: 'pick' }), []);
  useEffect(() => {
    if (!over) return;
    track('play_finished', { game: 'pick' });
    AccessibilityInfo.announceForAccessibility(t('play.pick.done'));
  }, [over, t]);

  const title = t('play.pick.title');
  if (feed.isPending) {
    return (
      <SimplePage title={title}>
        <LoadingState />
      </SimplePage>
    );
  }
  if (items.length === 0 && feed.isError) {
    return (
      <SimplePage title={title}>
        <ErrorState message={errorMessage(feed.error, t)} onRetry={() => void feed.refetch()} />
      </SimplePage>
    );
  }
  if (pairs.length === 0) {
    return (
      <SimplePage title={title}>
        <EmptyState
          title={t('play.pick.few')}
          body={t('play.pick.fewBody')}
          action={
            <Button
              label={t('play.pick.explore')}
              onPress={() => router.navigate('/discover' as never)}
            />
          }
        />
      </SimplePage>
    );
  }

  if (over) {
    const top = favouriteMaker(picks);
    const maker = top && makers.find((m) => m.handle === top.handle);
    return (
      <SimplePage title={title} flush>
        <Block>
          <SectionTitle title={t('play.pick.done')} subtitle={t('play.pick.doneBody')} />
          <TileGrid items={picks} width={contentWidth} source="feed" />
        </Block>
        {maker ? (
          <Block>
            <SectionTitle title={t('play.pick.maker')} />
            <MakerRow maker={maker} />
          </Block>
        ) : null}
        <Block>
          <Button
            variant="secondary"
            label={t('play.pick.again')}
            onPress={() => {
              setPicks([]);
              setSeed((s) => s + 1);
            }}
          />
        </Block>
      </SimplePage>
    );
  }

  const pair = pairs[picks.length]!;
  const choose = (item: FeedItem) => {
    if (chosen) return;
    setChosen(item.id);
    timer.current = setTimeout(() => {
      setChosen(null);
      setPicks((p) => [...p, item]);
    }, SEEN_MS);
  };
  // Two beside each other; one under the other where large words need the room.
  const stacked = fontScale >= 1.6;
  const cardWidth = stacked ? contentWidth : (contentWidth - theme.space[3]) / 2;
  return (
    <SimplePage title={title} flush>
      <Block>
        <Text color="inkMuted">{t('play.pick.how')}</Text>
        <Progress done={picks.length} of={pairs.length} />
        <Deal key={picks.length}>
          <View
            style={{
              flexDirection: stacked ? 'column' : 'row',
              gap: theme.space[3],
              alignItems: 'stretch',
            }}
          >
            {pair.map((item) => (
              <Choice
                key={item.id}
                item={item}
                width={cardWidth}
                stacked={stacked}
                state={chosen === null ? 'open' : chosen === item.id ? 'chosen' : 'other'}
                onPress={() => choose(item)}
              />
            ))}
          </View>
        </Deal>
      </Block>
      {picks.length > 0 ? (
        <Block>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View
              accessible
              accessibilityLabel={t('play.pick.soFar', { count: picks.length })}
              style={{ flexDirection: 'row', gap: theme.space[2] }}
            >
              {picks.map((p) => (
                <View key={p.id} style={{ width: 52, height: 52 }}>
                  <XImage
                    image={p.photo}
                    aspectRatio={1}
                    borderRadius={theme.radius.sm}
                    accessibilityLabel=""
                  />
                </View>
              ))}
            </View>
          </ScrollView>
        </Block>
      ) : null}
    </SimplePage>
  );
}

function Progress({ done, of }: { done: number; of: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={t('play.pick.round', { round: done + 1, total: of })}
      style={{ flexDirection: 'row', gap: 6 }}
    >
      {Array.from({ length: of }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 5,
            borderRadius: 3,
            backgroundColor: i < done ? theme.colors.brandFill : theme.colors.line,
          }}
        />
      ))}
    </View>
  );
}

/** The next two come in from the right, like cards that are dealt. */
function Deal({ children }: { children: React.ReactNode }) {
  const calm = useReducedMotion();
  const at = useSharedValue(calm ? 1 : 0);
  useEffect(() => {
    at.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
  }, [at]);
  const style = useAnimatedStyle(() => ({
    opacity: at.value,
    transform: [{ translateX: (1 - at.value) * 48 }],
  }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Choice({
  item,
  width,
  stacked,
  state,
  onPress,
}: {
  item: FeedItem;
  width: number;
  stacked: boolean;
  state: 'open' | 'chosen' | 'other';
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const calm = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const language = useSession((s) => s.language);
  const title = language === 'ta' ? item.titleTa || item.title : item.title;
  const price = formatPaise(item.fromPricePaise);
  const priceLabel = item.hasOptions ? t('catalog.from', { price }) : price;
  const heart = useSharedValue(0);
  const fade = useSharedValue(1);
  useEffect(() => {
    const duration = calm ? 0 : 200;
    if (state === 'chosen') {
      heart.value = withTiming(1, { duration, easing: Easing.out(Easing.back(2)) });
    }
    if (state === 'other') fade.value = withTiming(0.35, { duration });
  }, [calm, fade, heart, state]);
  const card = useAnimatedStyle(() => ({ opacity: fade.value }));
  const mark = useAnimatedStyle(() => ({
    opacity: Math.min(1, heart.value),
    transform: [{ scale: heart.value }],
  }));
  return (
    <Animated.View style={[{ width }, card]}>
      <Press
        accessibilityRole="button"
        accessibilityLabel={`${t('play.pick.choose')}: ${title}, ${item.maker.businessName}, ${priceLabel}`}
        disabled={state !== 'open'}
        onPress={onPress}
        style={{
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.surfaceRaised,
          overflow: 'hidden',
        }}
      >
        <View>
          <XImage
            image={item.photo}
            aspectRatio={0.8}
            borderRadius={0}
            accessibilityLabel={title}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              right: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Animated.View
              style={[
                {
                  width: 72,
                  height: 72,
                  borderRadius: 36,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.colors.surfaceRaised,
                },
                mark,
              ]}
            >
              <Heart size={36} color={theme.colors.coral} fill={theme.colors.coral} />
            </Animated.View>
          </View>
        </View>
        <View style={{ padding: theme.space[3], gap: 2 }}>
          {/* Side by side: always the room of two lines, so both cards end at the same height. */}
          <Text
            weight={600}
            numberOfLines={2}
            style={{ minHeight: stacked ? undefined : 48 * fontScale }}
          >
            {title}
          </Text>
          <Text variant="label" weight={400} color="inkMuted" numberOfLines={1}>
            {item.maker.businessName}
          </Text>
          <Text variant="price">{priceLabel}</Text>
        </View>
      </Press>
    </Animated.View>
  );
}
