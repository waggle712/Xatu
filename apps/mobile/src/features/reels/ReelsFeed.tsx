import type { ReelView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  View,
  useWindowDimensions,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavSpace } from '../../components/floatingNav';
import { BackButton } from '../../components/BackButton';
import { LightStatusBar } from '../../components/LightStatusBar';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useAppActive, useIsOnline } from '../../lib/network';
import { ProductQuickView } from '../catalog/QuickView';
import { useBuyerLocation } from '../discovery/useBuyerLocation';
import { useServerFlag } from '../flags/api';
import { postReelView, reelsFromPages, trailingEmptyPages, useReel, useReelsFeed } from './api';
import { useDeviceId } from './deviceId';
import { CommentsSheet } from './CommentsSheet';
import { ReelCard } from './ReelCard';

/** A view shorter than this was a scroll past, not a watch, and isn't reported. */
const MIN_VIEW_MS = 1_000;
/** Pages in a row that may bring nothing new before the feed stops and shows its end. */
const MAX_EMPTY_PAGES = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Open =
  { kind: 'product'; product: ReelView['products'][number] } | { kind: 'comments'; reel: ReelView };
type Watch = { id: string; ms: number; since: number | null; completed: boolean };

/**
 * Full-screen reels, one a page. Only the focused reel plays; it and the next one have a player
 * (at most 2 mounted), the rest show their cover. Leaving a reel reports how long its video was
 * really playing (loading and buffering don't count). A reel whose video fails is skipped once
 * and never reported; when there is nothing to skip to it says so, with a retry.
 */
export function ReelPager({
  reels,
  deviceId,
  onEndReached,
  footer,
}: {
  reels: ReelView[];
  deviceId: string | undefined;
  onEndReached?: () => void;
  /** Under the last reel: "loading more" or the end of the feed. */
  footer?: React.JSX.Element;
}) {
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  // The tab bar and insets are outside this frame, so measure it; the window is a first guess.
  const height = measured || windowHeight;
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();
  // With reduced motion switched on, no video starts by itself.
  const [userPaused, setUserPaused] = useState(reduced);
  const focused = useIsFocused();
  const appActive = useAppActive();
  const visible = focused && appActive;
  // A product or the comments over the reel: it waits, and goes on when they close.
  const [sheet, setSheet] = useState<Open | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  const comments = useServerFlag('reel_comments');
  const playing = visible && !userPaused && !sheet;
  const list = useRef<FlatList<ReelView>>(null);

  const current = Math.min(index, Math.max(0, reels.length - 1));
  const activeId = reels[current]?.id ?? null;

  // ── View reports ──
  const deviceRef = useRef(deviceId);
  deviceRef.current = deviceId;
  const watch = useRef<Watch | null>(null);
  const flush = useCallback(() => {
    const w = watch.current;
    watch.current = null;
    if (!w) return;
    if (w.since !== null) w.ms += Date.now() - w.since;
    if (w.ms < MIN_VIEW_MS && !w.completed) return;
    const device = deviceRef.current;
    void postReelView(w.id, {
      watchedMs: Math.round(w.ms),
      completed: w.completed,
      ...(device ? { deviceId: device } : {}),
    });
  }, []);

  /** What the players last said: which reel is really playing (not just asked to play). */
  const real = useRef<{ id: string | null; playing: boolean }>({ id: null, playing: false });

  useEffect(() => {
    // Left this reel, the tab or the app: report what was watched.
    if (watch.current && (watch.current.id !== activeId || !visible)) flush();
    if (!activeId || !visible || watch.current) return;
    watch.current = { id: activeId, ms: 0, since: null, completed: false };
    // Its player may have started before this effect ran (child effects run first).
    if (real.current.id === activeId && real.current.playing) watch.current.since = Date.now();
  }, [activeId, visible, flush]);
  useEffect(() => flush, [flush]);

  const onPlayingChange = useCallback((id: string, isPlaying: boolean) => {
    if (isPlaying) real.current = { id, playing: true };
    else if (real.current.id === id) real.current = { id, playing: false };
    const w = watch.current;
    if (w?.id !== id) return;
    if (isPlaying && w.since === null) w.since = Date.now();
    else if (!isPlaying && w.since !== null) {
      w.ms += Date.now() - w.since;
      w.since = null;
    }
  }, []);

  const onCompleted = useCallback((id: string) => {
    if (watch.current?.id === id) watch.current.completed = true;
  }, []);

  // ── Paging ──
  const goTo = useCallback(
    (i: number) => {
      if (i < 0 || i >= reels.length) return;
      setIndex(i);
      setUserPaused(reduced);
      list.current?.scrollToIndex({ index: i, animated: true });
    },
    [reduced, reels.length],
  );

  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const skipped = useRef(new Set<string>());
  const skip = useCallback(
    (id: string) => {
      if (skipped.current.has(id)) return;
      skipped.current.add(id);
      goTo(current + 1);
    },
    [current, goTo],
  );
  const onPlayerError = useCallback(
    (id: string) => {
      // A reel that didn't play is never reported as watched.
      if (watch.current?.id === id) watch.current = null;
      if (real.current.id === id) real.current = { id, playing: false };
      setFailed((f) => new Set(f).add(id));
      if (id === activeId) skip(id);
    },
    [activeId, skip],
  );
  // A preloaded reel that failed is skipped when it comes into focus.
  useEffect(() => {
    if (activeId && failed.has(activeId)) skip(activeId);
  }, [activeId, failed, skip]);
  const retry = useCallback((id: string) => {
    skipped.current.delete(id);
    setFailed((f) => {
      const next = new Set(f);
      next.delete(id);
      return next;
    });
  }, []);

  const onMomentumScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.y / height);
    const next = Math.min(Math.max(i, 0), reels.length - 1);
    if (next !== index) {
      setIndex(next);
      setUserPaused(reduced);
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h > 0 && h !== measured) setMeasured(h);
  };

  const togglePause = useCallback(() => setUserPaused((p) => !p), []);
  const extraData = useMemo(
    () => ({ current, playing, userPaused, height, failed, comments }),
    [current, playing, userPaused, height, failed, comments],
  );

  return (
    <View
      testID="reels-pager-frame"
      style={{ flex: 1, backgroundColor: theme.colors.photoBlack }}
      onLayout={onLayout}
    >
      <LightStatusBar />
      <FlatList
        ref={list}
        testID="reels-pager"
        data={reels}
        keyExtractor={(r) => r.id}
        extraData={extraData}
        renderItem={({ item, index: i }) => (
          <ReelCard
            reel={item}
            height={height}
            mountPlayer={i === current || i === current + 1}
            playing={playing && i === current}
            paused={userPaused && i === current}
            failed={failed.has(item.id)}
            deviceId={deviceId}
            onTogglePause={togglePause}
            onPlayerError={onPlayerError}
            onPlayingChange={onPlayingChange}
            onCompleted={onCompleted}
            onRetry={retry}
            onOpenProduct={(product) => setSheet({ kind: 'product', product })}
            onOpenComments={comments ? () => setSheet({ kind: 'comments', reel: item }) : undefined}
          />
        )}
        ListFooterComponent={footer}
        getItemLayout={(_d, i) => ({ length: height, offset: height * i, index: i })}
        pagingEnabled
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        windowSize={3}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        removeClippedSubviews
        onMomentumScrollEnd={onMomentumScrollEnd}
        onEndReached={onEndReached}
        onEndReachedThreshold={2}
      />
      {sheet?.kind === 'product' ? (
        <ProductQuickView subject={sheet.product} source="reel" onClose={closeSheet} />
      ) : null}
      {sheet?.kind === 'comments' ? <CommentsSheet reel={sheet.reel} onClose={closeSheet} /> : null}
    </View>
  );
}

/** A plain themed page for the states that have no video (loading, empty, error, offline). */
function StatePage({ children, back = false }: { children: React.ReactNode; back?: boolean }) {
  const theme = useTheme();
  const space = useNavSpace();
  return (
    <SafeAreaView
      edges={['top']}
      style={{
        flex: 1,
        backgroundColor: theme.colors.surface,
        padding: theme.space[4],
        paddingBottom: theme.space[4] + space,
      }}
    >
      {back ? <BackButton /> : null}
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.space[4] }}>{children}</View>
    </SafeAreaView>
  );
}

const isFeatureOff = (err: unknown) =>
  err instanceof ApiRequestError && err.status === 404 && err.code === 'feature_off';

/** The Reels tab: followed shops' new reels, then reels near the buyer. */
export function ReelsFeed() {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const enabled = useServerFlag('reels');
  const location = useBuyerLocation();
  const deviceId = useDeviceId();
  const online = useIsOnline();
  const feed = useReelsFeed(location.point, deviceId, enabled);
  const pages = feed.data?.pages;
  const reels = useMemo(() => reelsFromPages(pages ?? []), [pages]);
  const emptyPages = useMemo(() => trailingEmptyPages(pages ?? []), [pages]);
  const more = !!feed.hasNextPage && emptyPages < MAX_EMPTY_PAGES;
  const { fetchNextPage, isFetchingNextPage } = feed;

  // A page of repeats (after a cursor restart) would leave nothing new to scroll to: fetch on.
  useEffect(() => {
    if (more && emptyPages > 0 && !isFetchingNextPage) void fetchNextPage?.();
  }, [more, emptyPages, isFetchingNextPage, fetchNextPage, pages?.length]);

  if (!enabled || isFeatureOff(feed.error)) {
    return (
      <StatePage>
        <EmptyState title={t('reels.off')} body={t('reels.offBody')} />
      </StatePage>
    );
  }
  if (!feed.data) {
    if (!online) {
      return (
        <StatePage>
          <EmptyState title={t('reels.offline')} body={t('reels.offlineBody')} />
        </StatePage>
      );
    }
    if (feed.isError) {
      return (
        <StatePage>
          <ErrorState message={errorMessage(feed.error, t)} onRetry={() => void feed.refetch()} />
        </StatePage>
      );
    }
    return (
      <StatePage>
        <LoadingState />
      </StatePage>
    );
  }
  if (reels.length === 0) {
    return (
      <StatePage>
        <EmptyState
          title={t('reels.emptyNearby')}
          body={t('reels.emptyNearbyBody')}
          action={
            <View style={{ gap: theme.space[3], alignSelf: 'stretch' }}>
              <Button
                label={t('reels.seeProducts')}
                onPress={() => router.navigate('/discover' as never)}
              />
              {location.point ? (
                <Button
                  variant="secondary"
                  label={t('states.retry')}
                  onPress={() => void feed.refetch()}
                />
              ) : (
                <Button
                  variant="secondary"
                  label={t('reels.useLocation')}
                  onPress={() => void location.request()}
                />
              )}
            </View>
          }
        />
      </StatePage>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.photoBlack }}>
      <ReelPager
        reels={reels}
        deviceId={deviceId}
        onEndReached={() => {
          if (more && !isFetchingNextPage) void fetchNextPage();
        }}
        footer={<FeedFooter loading={!!isFetchingNextPage} ended={!more} />}
      />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: insets.top + theme.space[2],
          left: theme.space[4],
          right: theme.space[4],
        }}
      >
        <OfflineBanner />
      </View>
    </View>
  );
}

/** Under the last reel: a spinner while more load, or a line saying that's all for now. */
function FeedFooter({ loading, ended }: { loading: boolean; ended: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const space = useNavSpace();
  if (!loading && !ended) return null;
  return (
    <View
      style={{
        minHeight: 72,
        alignItems: 'center',
        justifyContent: 'center',
        padding: theme.space[4],
        paddingBottom: theme.space[4] + space,
        backgroundColor: theme.colors.photoBlack,
      }}
    >
      {loading ? (
        <ActivityIndicator
          color={theme.colors.onPhoto}
          accessibilityLabel={t('reels.loadingMore')}
        />
      ) : (
        <Text
          variant="label"
          maxFontSizeMultiplier={2}
          color="onPhoto"
          style={{ textAlign: 'center' }}
        >
          {t('reels.endOfFeed')}
        </Text>
      )}
    </View>
  );
}

/** One reel, opened from a shared link (/r/<id>) or elsewhere in the app. */
export function ReelDetail({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const enabled = useServerFlag('reels');
  const valid = UUID.test(id);
  const deviceId = useDeviceId();
  const online = useIsOnline();
  const query = useReel(id.toLowerCase(), enabled && valid);
  const reels = useMemo(() => (query.data ? [query.data] : []), [query.data]);

  const gone =
    query.error instanceof ApiRequestError &&
    query.error.status === 404 &&
    query.error.code !== 'feature_off';
  if (!enabled || !valid || gone || isFeatureOff(query.error)) {
    return (
      <StatePage back>
        <EmptyState title={t('reels.unavailable')} body={t('reels.unavailableBody')} />
      </StatePage>
    );
  }
  if (!query.data) {
    if (!online) {
      return (
        <StatePage back>
          <EmptyState title={t('reels.offline')} body={t('reels.offlineBody')} />
        </StatePage>
      );
    }
    if (query.isError) {
      return (
        <StatePage back>
          <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
        </StatePage>
      );
    }
    return (
      <StatePage back>
        <LoadingState />
      </StatePage>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.photoBlack }}>
      <ReelPager reels={reels} deviceId={deviceId} />
      <View
        style={{
          position: 'absolute',
          top: insets.top + theme.space[1],
          left: theme.space[4],
          borderRadius: 24,
          backgroundColor: theme.colors.surfaceRaised,
          paddingLeft: 12,
        }}
      >
        <BackButton />
      </View>
    </View>
  );
}
