import { APP_NAME } from '@xatu/config/brand';
import { useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router, useIsFocused } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import stillEn from '../../../assets/home/stork-en.jpg';
import filmEn from '../../../assets/home/stork-en.mp4';
import stillTa from '../../../assets/home/stork-ta.jpg';
import filmTa from '../../../assets/home/stork-ta.mp4';
import { Blend } from '../../components/Blend';
import { Press } from '../../components/varor';
import { useAppActive } from '../../lib/network';
import { useSession } from '../../store/session';

/** The words are in the picture, so each language has its own film, and one still moment of it. */
const FILMS = { en: { film: filmEn, still: stillEn }, ta: { film: filmTa, still: stillTa } };

/** Where the page's own top part ends: the search field stays there and covers what goes under it. */
const TOP = 56;

export interface HomeAnimationHandle {
  /** The page tells how far it has scrolled, so the film rests while nobody can see it. */
  scrolled: (y: number) => void;
}

/**
 * The stork that brings a letter, on the green of Home's own top, from edge to edge. 18 seconds, no
 * sound, starts over. The page's sheet covers its last SHEET_OVER points: the feet and the envelope
 * go behind it.
 */
export function HomeAnimation({ width, ref }: { width: number; ref?: Ref<HomeAnimationHandle> }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const calm = useReducedMotion();
  const { film, still } = FILMS[useSession((s) => s.language) === 'ta' ? 'ta' : 'en'];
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
      style={{ alignItems: 'center' }}
    >
      <Press
        accessibilityRole="button"
        accessibilityLabel={t('v.home.animation', { app: APP_NAME })}
        onPress={() => router.navigate('/discover')}
        haptic={false}
        style={{ width, aspectRatio: 1280 / 784, backgroundColor: theme.colors.plum }}
      >
        {calm ? (
          <Image source={still} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Film key={film} film={film} playing={focused && appActive && inView} />
        )}
        {/* A film's green is never quite the page's green: this hides where they meet. */}
        <Blend color={theme.colors.plum} height={8} from="top" />
      </Press>
    </View>
  );
}

function Film({ film, playing }: { film: number; playing: boolean }) {
  const player = useVideoPlayer(film, (p) => {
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
      // Android: a surface of its own would lie over the sheet's round corners.
      surfaceType="textureView"
      accessible={false}
      pointerEvents="none"
    />
  );
}
