import { APP_NAME } from '@xatu/config/brand';
import { type ReelView, sharePath, shareUrl } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useVideoPlayer, type VideoPlayer, VideoView } from 'expo-video';
import { Flag, Heart, MessageCircle, Play, Share2, Volume2, VolumeX } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useNavSpace } from '../../components/floatingNav';
import { usePop } from '../../components/varor';
import { WEB_URL } from '../../lib/config';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { askSignIn, openSignedIn, useResume } from '../auth/afterSignIn';
import { AskSellerButton } from '../shopchat/AskSellerButton';
import { FollowButton } from '../social/SocialButtons';
import { useReelLike } from './api';
import { ProductStrip } from './ProductStrip';
import { useReelSound } from './sound';

const DOUBLE_TAP_MS = 300;

export type ReelCardProps = {
  reel: ReelView;
  height: number;
  /** Only the focused reel and the next one get a player (at most 2 at once). */
  mountPlayer: boolean;
  playing: boolean;
  /** The person paused it (not: another page is open): shows a play sign over the video. */
  paused?: boolean;
  /** The video failed to load or play: shows a message and a retry instead of the player. */
  failed?: boolean;
  deviceId: string | undefined;
  onTogglePause: () => void;
  onPlayerError: (reelId: string) => void;
  /** The player really started or stopped (loading and buffering are not playing). */
  onPlayingChange?: (reelId: string, isPlaying: boolean) => void;
  /** The video reached its end (it loops, so this can come more than once). */
  onCompleted: (reelId: string) => void;
  onRetry?: (reelId: string) => void;
  onOpenProduct: (product: ReelView['products'][number]) => void;
  /** Left out while comments are switched off. */
  onOpenComments?: (() => void) | undefined;
};

/**
 * One full-screen reel: the video (or its cover), the shop, caption, actions and products. What
 * lies over the video is light in light and dark mode alike, over a dark fade at the bottom.
 */
export function ReelCard({
  reel,
  height,
  mountPlayer,
  playing,
  paused = false,
  failed = false,
  deviceId,
  onTogglePause,
  onPlayerError,
  onPlayingChange,
  onCompleted,
  onRetry,
  onOpenProduct,
  onOpenComments,
}: ReelCardProps) {
  const theme = useTheme();
  const space = useNavSpace();
  const { t } = useTranslation();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const like = useReelLike(reel.id);
  const heart = usePop();
  const { muted, toggle: toggleSound } = useReelSound();
  const insets = useSafeAreaInsets();
  // Mirrors the cache, so a second double tap never sends a second like before it updates.
  const [liked, setLiked] = useState(reel.liked);
  const [likes, setLikes] = useState(reel.likes);
  useEffect(() => {
    setLiked(reel.liked);
    setLikes(reel.likes);
  }, [reel.liked, reel.likes]);

  const setLike = (on: boolean) => {
    if (!signedIn) {
      askSignIn({ reason: 'like', button: `like:${reel.id}` });
      return;
    }
    if (on === liked) return;
    setLiked(on);
    setLikes((n) => Math.max(0, n + (on ? 1 : -1)));
    if (on) heart.pop();
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    like.mutate(
      { on },
      {
        onError: (err) => {
          setLiked(!on);
          setLikes((n) => Math.max(0, n + (on ? -1 : 1)));
          Alert.alert(t('reels.likeFailed'), errorMessage(err, t));
        },
      },
    );
  };

  useResume(`like:${reel.id}`, () => setLike(true));
  useResume(`comment:${reel.id}`, () => onOpenComments?.());

  // One tap pauses or plays (after a short wait); two quick taps like, and never unlike.
  const lastTap = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
    },
    [],
  );
  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      if (tapTimer.current) clearTimeout(tapTimer.current);
      tapTimer.current = null;
      lastTap.current = 0;
      setLike(true);
      return;
    }
    lastTap.current = now;
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      onTogglePause();
    }, DOUBLE_TAP_MS);
  };

  const share = () => {
    const url = shareUrl(WEB_URL, sharePath({ type: 'reel', id: reel.id }));
    const text = t('reels.shareText', { name: reel.shop.businessName, app: APP_NAME });
    // iOS shows the url as a rich link; Android only sends `message`, so the link goes in it.
    void Share.share(
      Platform.OS === 'ios' ? { message: text, url } : { message: `${text}\n${url}` },
    ).catch(() => undefined);
  };

  const report = () => openSignedIn(`/report?reelId=${reel.id}`, 'report');

  return (
    <View style={{ height, backgroundColor: theme.colors.photoBlack }}>
      <Image
        source={{ uri: reel.coverUrl }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        accessible={false}
      />
      {mountPlayer && !failed ? (
        <ReelVideo
          url={reel.videoUrl}
          playing={playing}
          muted={muted}
          onError={() => onPlayerError(reel.id)}
          onPlayingChange={(isPlaying) => onPlayingChange?.(reel.id, isPlaying)}
          onCompleted={() => onCompleted(reel.id)}
        />
      ) : null}

      <Fade height={Math.round(height * 0.56) + space} />
      <Fade top height={insets.top + 48} />

      <Pressable
        testID="reel-tap-area"
        accessibilityRole="button"
        accessibilityLabel={t(playing ? 'reels.pause' : 'reels.play')}
        accessibilityHint={t('reels.doubleTapHint')}
        onPress={onTap}
        style={StyleSheet.absoluteFill}
      />

      {paused && !failed ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.centre]}>
          <View style={[styles.playSign, { backgroundColor: theme.colors.scrim }]}>
            <Play size={34} color={theme.colors.onPhoto} fill={theme.colors.onPhoto} />
          </View>
        </View>
      ) : null}

      {failed ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            top: '30%',
            left: theme.space[6],
            right: theme.space[6],
            alignItems: 'center',
            gap: theme.space[3],
            padding: theme.space[4],
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.scrim,
          }}
        >
          <Text
            variant="label"
            maxFontSizeMultiplier={2}
            color="onPhoto"
            style={{ textAlign: 'center' }}
          >
            {t('reels.playFailed')}
          </Text>
          <Button
            variant="secondary"
            label={t('states.retry')}
            onPress={() => onRetry?.(reel.id)}
          />
        </View>
      ) : null}

      <View
        style={{ position: 'absolute', top: insets.top + theme.space[2], right: theme.space[2] }}
      >
        <OverlayButton label={t(muted ? 'reels.unmute' : 'reels.mute')} onPress={toggleSound}>
          {muted ? (
            <VolumeX size={24} strokeWidth={1.9} color={theme.colors.onPhoto} />
          ) : (
            <Volume2 size={24} strokeWidth={1.9} color={theme.colors.onPhoto} />
          )}
        </OverlayButton>
      </View>

      {/* Actions on the right. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          right: theme.space[2],
          bottom: (reel.products.length ? 120 : theme.space[8]) + space,
          alignItems: 'center',
          gap: theme.space[3],
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <OverlayButton
            label={t(liked ? 'reels.unlike' : 'reels.like')}
            selected={liked}
            onPress={() => setLike(!liked)}
          >
            <Animated.View style={heart.style}>
              <Heart
                size={28}
                strokeWidth={1.9}
                color={liked ? theme.colors.coral : theme.colors.onPhoto}
                fill={liked ? theme.colors.coral : 'transparent'}
              />
            </Animated.View>
          </OverlayButton>
          <Count value={likes} label={t('reels.likes', { count: likes })} />
        </View>
        {onOpenComments ? (
          <View style={{ alignItems: 'center' }}>
            <OverlayButton label={t('reels.comments.open')} onPress={onOpenComments}>
              <MessageCircle size={26} strokeWidth={1.9} color={theme.colors.onPhoto} />
            </OverlayButton>
            <Count
              value={reel.comments}
              label={t('reels.comments.count', { count: reel.comments })}
            />
          </View>
        ) : null}
        <OverlayButton label={t('reels.share')} onPress={share}>
          <Share2 size={25} strokeWidth={1.9} color={theme.colors.onPhoto} />
        </OverlayButton>
        <OverlayButton label={t('reels.report')} onPress={report}>
          <Flag size={24} strokeWidth={1.9} color={theme.colors.onPhoto} />
        </OverlayButton>
      </View>

      {/* Shop, caption, ask, products at the bottom. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          // The floating menu lies over the video; on a page without it this is 0.
          paddingBottom: space || theme.space[4],
          gap: theme.space[3],
        }}
      >
        <View
          pointerEvents="box-none"
          style={{
            paddingLeft: theme.space[4],
            paddingRight: 72,
            gap: theme.space[2],
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: theme.space[2],
            }}
          >
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={t('reels.openShop', { name: reel.shop.businessName })}
              onPress={() => router.push(`/s/${reel.shop.handle}` as never)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[1],
                minHeight: 48,
                flexShrink: 1,
              }}
            >
              <Text
                variant="label"
                numberOfLines={1}
                maxFontSizeMultiplier={2}
                color="onPhoto"
                style={{ flexShrink: 1 }}
              >
                {reel.shop.businessName}
              </Text>
              {reel.shop.verified ? <VerifiedIcon size={16} color={theme.colors.onPhoto} /> : null}
            </Pressable>
            <FollowButton
              handle={reel.shop.handle}
              businessName={reel.shop.businessName}
              sourceReelId={reel.id}
              onPhoto
            />
          </View>
          {reel.caption ? (
            <Text numberOfLines={3} maxFontSizeMultiplier={2} color="onPhoto">
              {reel.caption}
            </Text>
          ) : null}
          <View style={{ alignSelf: 'flex-start' }}>
            <AskSellerButton
              shopHandle={reel.shop.handle}
              context={{ type: 'reel', id: reel.id }}
              onPhoto
            />
          </View>
        </View>
        <ProductStrip
          reelId={reel.id}
          products={reel.products}
          deviceId={deviceId}
          onOpen={onOpenProduct}
        />
      </View>
    </View>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  return (
    <Text
      variant="caption"
      weight={600}
      maxFontSizeMultiplier={1.5}
      color="onPhoto"
      accessibilityLabel={label}
    >
      {value}
    </Text>
  );
}

/**
 * Dark at the edge and clear towards the middle, so words can be read and the video still shows.
 * `top` is the lighter one behind the clock and battery.
 */
export function Fade({ height, top = false }: { height: number; top?: boolean }) {
  const theme = useTheme();
  const dark = theme.colors.photoBlack;
  const id = top ? 'reel-fade-top' : 'reel-fade';
  return (
    <Svg
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, ...(top ? { top: 0 } : { bottom: 0 }) }}
      width="100%"
      height={height}
      viewBox="0 0 10 10"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient id={id} x1="0" y1={top ? '1' : '0'} x2="0" y2={top ? '0' : '1'}>
          <Stop offset="0" stopColor={dark} stopOpacity={0} />
          <Stop offset="0.5" stopColor={dark} stopOpacity={top ? 0.3 : 0.5} />
          <Stop offset="1" stopColor={dark} stopOpacity={top ? 0.6 : 0.86} />
        </LinearGradient>
      </Defs>
      <Rect width={10} height={10} fill={`url(#${id})`} />
    </Svg>
  );
}

/** A round 48dp button over the video. */
export function OverlayButton({
  label,
  selected,
  onPress,
  children,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.scrim,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

const setMuted = (player: VideoPlayer, muted: boolean) => {
  player.muted = muted;
};

/**
 * The player for one reel. It loops; reaching the end counts as completed (on Android a looping
 * player never fires playToEnd, so the time is watched too). A load or playback error is passed
 * up so the feed can move on.
 */
export function ReelVideo({
  url,
  playing,
  muted,
  onError,
  onPlayingChange,
  onCompleted,
}: {
  url: string;
  playing: boolean;
  muted: boolean;
  onError: () => void;
  onPlayingChange: (isPlaying: boolean) => void;
  onCompleted: () => void;
}) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.timeUpdateEventInterval = 0.5;
  });
  const callbacks = useRef({ onError, onPlayingChange, onCompleted });
  callbacks.current = { onError, onPlayingChange, onCompleted };

  useEffect(() => {
    let last = 0;
    const subs = [
      player.addListener('statusChange', ({ status }) => {
        if (status === 'error') callbacks.current.onError();
      }),
      player.addListener('playingChange', ({ isPlaying }) =>
        callbacks.current.onPlayingChange(isPlaying),
      ),
      player.addListener('playToEnd', () => callbacks.current.onCompleted()),
      player.addListener('timeUpdate', ({ currentTime }) => {
        const duration = player.duration;
        const nearEnd = duration > 0 && currentTime >= duration - 0.75;
        const wrapped = currentTime + 1 < last;
        if (nearEnd || wrapped) callbacks.current.onCompleted();
        last = currentTime;
      }),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      // A player going away has stopped playing.
      callbacks.current.onPlayingChange(false);
    };
  }, [player]);

  useEffect(() => {
    setMuted(player, muted);
  }, [player, muted]);

  // After the listeners, so the first playingChange is heard.
  useEffect(() => {
    if (playing) player.play();
    else player.pause();
  }, [player, playing]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  centre: { alignItems: 'center', justifyContent: 'center' },
  playSign: {
    width: 76,
    height: 76,
    borderRadius: 38,
    paddingLeft: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
