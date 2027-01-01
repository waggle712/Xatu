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
import { useLaunch } from '../../lib/launch';
import { useAppActive } from '../../lib/network';
import { useSession } from '../../store/session';

/** The words are in the picture, so each language has its own film, and one still moment of it. */
const FILMS = { en: { film: filmEn, still: stillEn }, ta: { film: filmTa, still: stillTa } };

/** Where the page's own top part ends: the search field stays there and covers what goes under it. */
const TOP = 56;

/** Of the film, width / height: as wide as the banner on a narrow phone, so she flies in from its edge. */
const SHAPE = 1440 / 560;

/** The middle of the film, width / height: the bird standing and the letter. Never cut off. */
const MIDDLE = 914 / 560;

/** The banner's height: small enough that the first prices stand on the same screen. */
export const bannerHeight = (width: number, windowHeight: number) =>
  Math.round(Math.min(width / MIDDLE, Math.max(128, Math.min(200, windowHeight * 0.18))));

export interface HomeAnimationHandle {
  /** The page tells how far it has scrolled, so the film rests while nobody can see it. */
  scrolled: (y: number) => void;
}

/**
 * The stork that brings a letter, on a rounded banner in its own green. 20 seconds, no sound,
 * starts over. The film keeps the banner's height and stands in the middle: a narrower banner hides
 * some of the empty green at its sides, a wider one goes on in green beside it.
 */
export function HomeAnimation({
  width,
  height,
  ref,
}: {
  width: number;
  height: number;
  ref?: Ref<HomeAnimationHandle>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const calm = useReducedMotion();
  const { film, still } = FILMS[useSession((s) => s.language) === 'ta' ? 'ta' : 'en'];
  const focused = useIsFocused();
  const appActive = useAppActive();
  const [inView, setInView] = useState(true);
  // Opening a film is slow work: done under the launch moment, it held that up by a second.
  const covered = useLaunch((s) => s.covered);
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
        style={{
          width,
          height,
          alignItems: 'center',
          borderRadius: theme.radius.lg,
          overflow: 'hidden',
          backgroundColor: theme.colors.plum,
        }}
      >
        <View testID="film" style={{ height, width: Math.ceil(height * SHAPE), flexShrink: 0 }}>
          {calm ? (
            <Image source={still} style={StyleSheet.absoluteFill} contentFit="contain" />
          ) : covered ? null : (
            <Film key={film} film={film} playing={focused && appActive && inView} />
          )}
          {/* A film's green is never quite the banner's green: these hide where they meet. */}
          <Blend color={theme.colors.plum} size={10} from="left" />
          <Blend color={theme.colors.plum} size={4} from="right" />
        </View>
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
      contentFit="contain"
      nativeControls={false}
      // Android: a surface of its own would lie over the banner's round corners.
      surfaceType="textureView"
      accessible={false}
      pointerEvents="none"
    />
  );
}
