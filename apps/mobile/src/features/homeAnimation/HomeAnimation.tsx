import { APP_NAME } from '@xatu/config/brand';
import { useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import FILM from '../../../assets/home/stork.mp4';
// One still moment, for people who asked their phone for less movement.
import STILL from '../../../assets/home/stork.jpg';
import { Press } from '../../components/varor';
import { useAppActive } from '../../lib/network';

/** Where the page's own top part ends: the search field stays there and covers what goes under it. */
const TOP = 56;

export interface HomeAnimationHandle {
  /** The page tells how far it has scrolled, so the film rests while nobody can see it. */
  scrolled: (y: number) => void;
}

/** The stork that brings a letter, at the top of Home. 18 seconds, no sound, starts over. */
export function HomeAnimation({ width, ref }: { width: number; ref?: Ref<HomeAnimationHandle> }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const still = useReducedMotion();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const [inView, setInView] = useState(true);
  const bottom = useRef(Number.POSITIVE_INFINITY);
  useImperativeHandle(ref, () => ({ scrolled: (y) => setInView(y < bottom.current + TOP) }), []);

  return (
    <View
      onLayout={({ nativeEvent: { layout } }) => {
        bottom.current = layout.y + layout.height;
      }}
      style={{ alignItems: 'center', paddingVertical: theme.space[3] }}
    >
      <Press
        accessibilityRole="button"
        accessibilityLabel={t('v.home.animation', { app: APP_NAME })}
        onPress={() => router.navigate('/discover')}
        style={{
          width,
          aspectRatio: 16 / 9,
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
          backgroundColor: theme.colors.plum,
        }}
      >
        {still ? (
          <Image source={STILL} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Film playing={focused && appActive && inView} />
        )}
      </Press>
    </View>
  );
}

function Film({ playing }: { playing: boolean }) {
  const player = useVideoPlayer(FILM, (p) => {
    p.loop = true;
    p.muted = true;
    // Never stops the music somebody is listening to.
    p.audioMixingMode = 'mixWithOthers';
  });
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
      // Android: a view of its own would ignore the rounded corners.
      surfaceType="textureView"
      accessible={false}
      pointerEvents="none"
    />
  );
}
