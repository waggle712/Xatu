import { APP_NAME } from '@xatu/config/brand';
import { type ReelView, sharePath, shareUrl } from '@xatu/shared';
import { Button, Text, useTheme, VerifiedIcon } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Flag, Heart, Share2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { WEB_URL } from '../../lib/config';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { AskSellerButton } from '../shopchat/AskSellerButton';
import { FollowButton } from '../social/SocialButtons';
import { useReelLike } from './api';
import { ProductStrip } from './ProductStrip';

/**
 * The video area is black in light and dark mode alike, so text and icons on it are always
 * light, over a dark scrim at the bottom.
 */
export const VIDEO_BG = '#000000';
export const ON_VIDEO = '#FFFFFF';
const SCRIM = 'rgba(0,0,0,0.45)';
const DOUBLE_TAP_MS = 300;

export type ReelCardProps = {
  reel: ReelView;
  height: number;
  /** Only the focused reel and the next one get a player (at most 2 at once). */
  mountPlayer: boolean;
  playing: boolean;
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
};

/** One full-screen reel: the video (or its cover), the shop, caption, actions and products. */
export function ReelCard({
  reel,
  height,
  mountPlayer,
  playing,
  failed = false,
  deviceId,
  onTogglePause,
  onPlayerError,
  onPlayingChange,
  onCompleted,
  onRetry,
}: ReelCardProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const like = useReelLike(reel.id);
  // Mirrors the cache, so a second double tap never sends a second like before it updates.
  const [liked, setLiked] = useState(reel.liked);
  const [likes, setLikes] = useState(reel.likes);
  useEffect(() => {
    setLiked(reel.liked);
    setLikes(reel.likes);
  }, [reel.liked, reel.likes]);

  const setLike = (on: boolean) => {
    if (!signedIn) {
      router.push('/welcome' as never);
      return;
    }
    if (on === liked) return;
    setLiked(on);
    setLikes((n) => Math.max(0, n + (on ? 1 : -1)));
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

  const report = () => {
    if (!signedIn) {
      router.push('/welcome' as never);
      return;
    }
    router.push({ pathname: '/report', params: { reelId: reel.id } } as never);
  };

  return (
    <View style={{ height, backgroundColor: VIDEO_BG }}>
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
          onError={() => onPlayerError(reel.id)}
          onPlayingChange={(isPlaying) => onPlayingChange?.(reel.id, isPlaying)}
          onCompleted={() => onCompleted(reel.id)}
        />
      ) : null}

      <Pressable
        testID="reel-tap-area"
        accessibilityRole="button"
        accessibilityLabel={t(playing ? 'reels.pause' : 'reels.play')}
        accessibilityHint={t('reels.doubleTapHint')}
        onPress={onTap}
        style={StyleSheet.absoluteFill}
      />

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
            backgroundColor: SCRIM,
          }}
        >
          <Text
            variant="label"
            maxFontSizeMultiplier={2}
            style={[styles.onVideo, { color: ON_VIDEO, textAlign: 'center' }]}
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

      {/* Actions on the right. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          right: theme.space[2],
          bottom: reel.products.length ? 120 : theme.space[8],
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
            <Heart
              size={30}
              strokeWidth={1.9}
              color={liked ? theme.colors.coral : ON_VIDEO}
              fill={liked ? theme.colors.coral : 'transparent'}
            />
          </OverlayButton>
          <Text
            variant="caption"
            maxFontSizeMultiplier={1.5}
            style={[styles.onVideo, { color: ON_VIDEO }]}
            accessibilityLabel={t('reels.likes', { count: likes })}
          >
            {likes}
          </Text>
        </View>
        <OverlayButton label={t('reels.share')} onPress={share}>
          <Share2 size={28} strokeWidth={1.75} color={ON_VIDEO} />
        </OverlayButton>
        <OverlayButton label={t('reels.report')} onPress={report}>
          <Flag size={26} strokeWidth={1.75} color={ON_VIDEO} />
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
          paddingTop: theme.space[6],
          paddingBottom: theme.space[4],
          gap: theme.space[3],
          backgroundColor: SCRIM,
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
                style={[styles.onVideo, { color: ON_VIDEO, flexShrink: 1 }]}
              >
                {reel.shop.businessName}
              </Text>
              {reel.shop.verified ? <VerifiedIcon size={16} color={ON_VIDEO} /> : null}
            </Pressable>
            <FollowButton
              handle={reel.shop.handle}
              businessName={reel.shop.businessName}
              sourceReelId={reel.id}
            />
          </View>
          {reel.caption ? (
            <Text
              numberOfLines={3}
              maxFontSizeMultiplier={2}
              style={[styles.onVideo, { color: ON_VIDEO }]}
            >
              {reel.caption}
            </Text>
          ) : null}
          <View style={{ alignSelf: 'flex-start' }}>
            <AskSellerButton
              shopHandle={reel.shop.handle}
              context={{ type: 'reel', id: reel.id }}
            />
          </View>
        </View>
        <ProductStrip reelId={reel.id} products={reel.products} deviceId={deviceId} />
      </View>
    </View>
  );
}

/** A round 48dp button over the video. */
function OverlayButton({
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
        backgroundColor: SCRIM,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );
}

/**
 * The player for one reel. It loops; reaching the end counts as completed (on Android a looping
 * player never fires playToEnd, so the time is watched too). A load or playback error is passed
 * up so the feed can move on.
 */
function ReelVideo({
  url,
  playing,
  onError,
  onPlayingChange,
  onCompleted,
}: {
  url: string;
  playing: boolean;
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
  onVideo: {
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
