import { formatPaise, type PublicProduct } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { Check, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Modal,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, PhotoPill, useAnnounce } from '../../components/varor';
import { XImage } from '../../components/XImage';
import type { Buy } from '../orders/useBuy';
import { SaveButton } from '../social/SocialButtons';
import { PhotoStrip } from './PhotoStrip';

type Photo = PublicProduct['photos'][number];

const MAX_SCALE = 4;
/** Pulled this far down (points), or thrown this fast, the photos close. */
const CLOSE_AT = 130;
const CLOSE_SPEED = 900;

/**
 * A product's photos on the whole screen: swipe to the next one, pinch or double tap to look
 * closer, pull down to go back. The price and "Add to bag" stay within reach.
 */
export function PhotoViewer({
  product,
  title,
  start,
  buy,
  onClose,
}: {
  product: PublicProduct;
  title: string;
  /** The photo to open on. */
  start: number;
  buy: Buy;
  /** Told which photo was showing, so the page can stay on it. */
  onClose: (index: number) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(start);
  const [zoomed, setZoomed] = useState(false);
  const [added, setAdded] = useState(false);
  useAnnounce(added ? t('bag.added') : null);
  const pull = useSharedValue(0);
  const swipe = useMemo(() => Gesture.Native(), []);
  const { photos } = product;
  const close = () => onClose(index);

  const shade = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [0, height * 0.5], [1, 0.25], 'clamp'),
  }));
  const chrome = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [0, 80], [1, 0], 'clamp'),
  }));
  const option = buy.optionLabel(buy.variant);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(
      Math.max(0, Math.min(photos.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))),
    );

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={{ flex: 1 }} testID="photo-viewer">
        <Animated.View
          style={[
            { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
            { backgroundColor: theme.colors.photoBlack },
            shade,
          ]}
        />
        <GestureDetector gesture={swipe}>
          <ScrollView
            ref={pager}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: start * width, y: 0 }}
            onMomentumScrollEnd={onScroll}
          >
            {photos.map((photo, i) => (
              <ZoomPhoto
                key={photo.id}
                photo={photo}
                active={i === index}
                swipe={swipe}
                width={width}
                height={height}
                pull={pull}
                zoomed={zoomed && i === index}
                onZoomed={setZoomed}
                onClose={close}
                label={`${title}, ${t('catalog.photos.photo', { n: i + 1, count: photos.length })}`}
              />
            ))}
          </ScrollView>
        </GestureDetector>

        <Animated.View
          style={[
            {
              position: 'absolute',
              top: insets.top + 4,
              right: theme.space[2],
              flexDirection: 'row',
              gap: theme.space[1],
            },
            chrome,
          ]}
        >
          <SaveButton overlay size={40} productId={product.id} title={title} source="product" />
          <IconButton
            overlay
            label={t('v.close')}
            icon={<X size={22} strokeWidth={2} color={theme.colors.ink} />}
            onPress={close}
          />
        </Animated.View>

        {zoomed ? null : (
          <Animated.View
            pointerEvents="box-none"
            style={[
              {
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                gap: theme.space[3],
                paddingTop: theme.space[3],
                paddingBottom: Math.max(insets.bottom, theme.space[4]),
                backgroundColor: theme.colors.scrim,
              },
              chrome,
            ]}
          >
            {photos.length > 1 ? (
              <PhotoStrip
                photos={photos}
                index={index}
                onPhoto
                onPick={(i) => {
                  setIndex(i);
                  pager.current?.scrollTo({ x: i * width, animated: true });
                }}
              />
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space[3],
                paddingHorizontal: theme.space[4],
              }}
            >
              <View style={{ flex: 1 }}>
                <Text variant="label" color="onPhoto" numberOfLines={1} maxFontSizeMultiplier={1.6}>
                  {title}
                </Text>
                <Text variant="heading" color="onPhoto" maxFontSizeMultiplier={1.6}>
                  {[formatPaise(buy.variant.pricePaise), option].filter(Boolean).join(', ')}
                </Text>
              </View>
              {buy.canBuy ? (
                <PhotoPill
                  solid
                  label={t(added ? 'bag.added' : 'v.product.addToBag')}
                  icon={added ? <Check size={18} color={theme.colors.photoBlack} /> : undefined}
                  busy={buy.adding}
                  onPress={() => {
                    setAdded(false);
                    buy.add(() => setAdded(true), close);
                  }}
                />
              ) : null}
            </View>
          </Animated.View>
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}

function ZoomPhoto({
  photo,
  active,
  swipe,
  width,
  height,
  pull,
  zoomed,
  onZoomed,
  onClose,
  label,
}: {
  photo: Photo;
  active: boolean;
  /** The sideways swipe between photos: two fingers moving apart must not count as one. */
  swipe: ReturnType<typeof Gesture.Native>;
  width: number;
  height: number;
  /** How far the photo is pulled down; the page behind shows through as it grows. */
  pull: SharedValue<number>;
  zoomed: boolean;
  onZoomed: (zoomed: boolean) => void;
  onClose: () => void;
  label: string;
}) {
  const scale = useSharedValue(1);
  const from = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  // Coming back to a photo shows it whole again.
  useEffect(() => {
    if (active) return;
    scale.value = 1;
    x.value = 0;
    y.value = 0;
  }, [active, scale, x, y]);
  const ratio = photo.width / photo.height;
  const shownHeight = Math.min(height, width / ratio);

  /** Keeps the photo's edges at the screen's edges, however far the finger goes. */
  const settle = () => {
    'worklet';
    const maxX = Math.max(0, (width * scale.value - width) / 2);
    const maxY = Math.max(0, (shownHeight * scale.value - height) / 2);
    x.value = withTiming(Math.min(maxX, Math.max(-maxX, x.value)), { duration: 160 });
    y.value = withTiming(Math.min(maxY, Math.max(-maxY, y.value)), { duration: 160 });
  };
  const whole = () => {
    'worklet';
    scale.value = withTiming(1, { duration: 180 });
    x.value = withTiming(0, { duration: 180 });
    y.value = withTiming(0, { duration: 180 });
    runOnJS(onZoomed)(false);
  };

  const pinch = Gesture.Pinch()
    .simultaneousWithExternalGesture(swipe)
    .onStart(() => {
      from.value = scale.value;
    })
    .onUpdate((e) => {
      scale.value = Math.max(0.8, Math.min(MAX_SCALE, from.value * e.scale));
    })
    .onEnd(() => {
      if (scale.value <= 1.05) {
        whole();
      } else {
        settle();
        runOnJS(onZoomed)(true);
      }
    });
  const move = Gesture.Pan()
    .enabled(zoomed)
    .averageTouches(true)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((e) => {
      x.value = startX.value + e.translationX;
      y.value = startY.value + e.translationY;
    })
    .onEnd(settle);
  const pullDown = Gesture.Pan()
    .enabled(!zoomed)
    .maxPointers(1)
    .activeOffsetY([-1000, 14])
    .failOffsetX([-14, 14])
    .onUpdate((e) => {
      pull.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (pull.value > CLOSE_AT || e.velocityY > CLOSE_SPEED) runOnJS(onClose)();
      else pull.value = withSpring(0, { damping: 30, stiffness: 320 });
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      if (scale.value > 1.05) {
        whole();
      } else {
        scale.value = withTiming(2.5, { duration: 200 });
        runOnJS(onZoomed)(true);
      }
    });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.value },
      { translateY: y.value + pull.value },
      { scale: scale.value },
    ],
  }));
  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, move, pullDown, doubleTap)}>
      <View style={{ width, height, justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View style={[{ width, alignItems: 'center' }, style]}>
          <XImage
            image={photo}
            aspectRatio={ratio}
            borderRadius={0}
            style={{ height: shownHeight }}
            accessibilityLabel={label}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
