import type { PublicProduct } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { XImage } from '../../components/XImage';
import type { Buy } from '../orders/useBuy';
import { PhotoStrip } from './PhotoStrip';
import { PhotoViewer } from './PhotoViewer';

export const photoHeightFor = (width: number) => Math.min(Math.round(width * 1.08), 520);

/** Swipeable photos with a counter and small photos to jump to; a tap shows them full screen. */
export function Gallery({
  product,
  title,
  width,
  buy,
}: {
  product: PublicProduct;
  title: string;
  width: number;
  buy: Buy;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const show = (i: number, animated: boolean) => {
    setIndex(i);
    pager.current?.scrollTo({ x: i * width, animated });
  };
  const height = photoHeightFor(width);
  const { photos } = product;
  const count = photos.length;
  if (count === 0) {
    return (
      <XImage
        image={null}
        aspectRatio={width / height}
        accessibilityLabel={title}
        borderRadius={0}
      />
    );
  }
  return (
    <View style={{ backgroundColor: theme.colors.surfaceRaised }}>
      <View>
        <ScrollView
          ref={pager}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={onScroll}
        >
          {photos.map((photo, i) => (
            <Pressable
              key={photo.id}
              accessibilityRole="imagebutton"
              accessibilityLabel={`${title}, ${t('catalog.photos.photo', { n: i + 1, count })}. ${t('v.product.zoom')}`}
              onPress={() => setOpen(i)}
              style={{ width, height }}
            >
              <XImage
                image={photo}
                aspectRatio={width / height}
                borderRadius={0}
                accessibilityLabel=""
              />
            </Pressable>
          ))}
        </ScrollView>
        {count > 1 ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              right: theme.space[4],
              bottom: theme.space[4],
              paddingHorizontal: 10,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor: theme.colors.scrim,
            }}
          >
            <Text variant="caption" weight={600} color="onPhoto" maxFontSizeMultiplier={1.4}>
              {index + 1} / {count}
            </Text>
          </View>
        ) : null}
      </View>
      {count > 1 ? (
        <View style={{ paddingTop: theme.space[3] }}>
          <PhotoStrip photos={photos} index={index} onPick={(i) => show(i, true)} />
        </View>
      ) : null}
      {open !== null ? (
        <PhotoViewer
          product={product}
          title={title}
          start={open}
          buy={buy}
          onClose={(i) => {
            setOpen(null);
            show(i, false);
          }}
        />
      ) : null}
    </View>
  );
}
