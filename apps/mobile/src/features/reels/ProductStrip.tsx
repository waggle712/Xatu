import { formatPaise, type ReelView } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { useSession } from '../../store/session';
import { postProductTap } from './api';

type Product = ReelView['products'][number];

/** "★ 4.6 (38)", or nothing before the first rating. */
export function ratingText(rating: Product['rating']): string | null {
  if (rating.average === null || rating.count === 0) return null;
  return `★ ${rating.average.toFixed(1)} (${rating.count})`;
}

/**
 * The products tagged in a reel, as a row of cards over the bottom of the video. Hidden when the
 * reel has none. A tap is posted (fire and forget) and opens the product over the reel.
 */
export function ProductStrip({
  reelId,
  products,
  deviceId,
  onOpen,
}: {
  reelId: string;
  products: Product[];
  deviceId: string | undefined;
  /** Left out in the maker's preview: the cards only show. */
  onOpen?: (product: Product) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  if (products.length === 0) return null;

  const open = (product: Product) => {
    if (!onOpen) return;
    void postProductTap(reelId, product.id, deviceId);
    onOpen(product);
  };

  return (
    <ScrollView
      testID="product-strip"
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={t('reels.products')}
      contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
    >
      {products.map((p) => {
        const title = (language === 'ta' && p.titleTa) || p.title;
        const price = formatPaise(Number(p.priceFromPaise));
        const rating = ratingText(p.rating);
        return (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={t('reels.productLabel', {
              title,
              price,
              rating: rating ?? '',
            }).trim()}
            disabled={!onOpen}
            onPress={() => open(p)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.space[2],
              minHeight: 56,
              maxWidth: 260,
              padding: theme.space[2],
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surfaceRaised,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            {p.imageUrl ? (
              <Image
                source={{ uri: p.imageUrl }}
                style={{ width: 44, height: 44, borderRadius: theme.radius.sm }}
                contentFit="cover"
                accessible={false}
              />
            ) : (
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: theme.radius.sm,
                  backgroundColor: theme.colors.surfaceWarm,
                }}
              />
            )}
            <View style={{ flexShrink: 1 }}>
              <Text variant="label" numberOfLines={1} maxFontSizeMultiplier={2}>
                {title}
              </Text>
              <View style={{ flexDirection: 'row', gap: theme.space[2], flexWrap: 'wrap' }}>
                <Text variant="caption" maxFontSizeMultiplier={2}>
                  {t('reels.priceFrom', { price })}
                </Text>
                {rating ? (
                  <Text variant="caption" color="goldText" maxFontSizeMultiplier={2}>
                    {rating}
                  </Text>
                ) : null}
              </View>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
