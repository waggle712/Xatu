import type { SellerProductCard } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { Image } from 'expo-image';
import { Play, Volume2, VolumeX, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProductStrip } from './ProductStrip';
import { Fade, OverlayButton, ReelVideo } from './ReelCard';

/** The maker's reel as buyers will see it, from the file on the phone, before it is posted. */
export function ReelPreview({
  videoUri,
  coverUri,
  shop,
  caption,
  products,
  onClose,
}: {
  videoUri: string;
  coverUri: string | null;
  shop: { name: string; verified: boolean };
  caption: string;
  products: SellerProductCard[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  const white = theme.colors.onPhoto;
  return (
    <Modal visible animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.colors.photoBlack }}>
        {coverUri ? (
          <Image
            source={{ uri: coverUri }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            accessible={false}
          />
        ) : null}
        {failed ? null : (
          <ReelVideo
            url={videoUri}
            playing={playing}
            muted={muted}
            onError={() => setFailed(true)}
            onPlayingChange={() => undefined}
            onCompleted={() => undefined}
          />
        )}
        <Fade height={Math.round(height * 0.5)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(playing ? 'reels.pause' : 'reels.play')}
          onPress={() => setPlaying((p) => !p)}
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          {playing || failed ? null : <Play size={44} color={white} fill={white} />}
        </Pressable>
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            top: insets.top + theme.space[2],
            left: theme.space[2],
            right: theme.space[2],
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <OverlayButton label={t('reels.post.previewClose')} onPress={onClose}>
            <X size={26} strokeWidth={2} color={white} />
          </OverlayButton>
          <OverlayButton
            label={t(muted ? 'reels.unmute' : 'reels.mute')}
            onPress={() => setMuted((m) => !m)}
          >
            {muted ? (
              <VolumeX size={24} strokeWidth={1.9} color={white} />
            ) : (
              <Volume2 size={24} strokeWidth={1.9} color={white} />
            )}
          </OverlayButton>
        </View>
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            paddingBottom: Math.max(insets.bottom, theme.space[4]),
            gap: theme.space[3],
          }}
        >
          <View
            pointerEvents="none"
            style={{ paddingHorizontal: theme.space[4], gap: theme.space[1] }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[1] }}>
              <Text variant="label" color="onPhoto" numberOfLines={1} style={{ flexShrink: 1 }}>
                {shop.name}
              </Text>
              {shop.verified ? <VerifiedIcon size={16} color={white} /> : null}
            </View>
            {caption ? (
              <Text color="onPhoto" numberOfLines={3} maxFontSizeMultiplier={2}>
                {caption}
              </Text>
            ) : null}
            <Text variant="caption" color="onPhoto">
              {t(products.length ? 'reels.post.previewTagged' : 'reels.post.previewPlain')}
            </Text>
          </View>
          <ProductStrip
            reelId=""
            deviceId={undefined}
            products={products.map((p) => ({
              id: p.id,
              title: p.title ?? t('reels.post.untitled'),
              titleTa: p.titleTa,
              priceFromPaise: String(p.fromPricePaise),
              hasOptions: p.hasOptions,
              imageUrl: p.photo?.urls.thumb ?? null,
              rating: { average: null, count: 0 },
            }))}
          />
        </View>
      </View>
    </Modal>
  );
}
