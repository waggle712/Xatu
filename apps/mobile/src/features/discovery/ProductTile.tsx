import { formatPaise, type Image } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { ShoppingCart } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Press, RatingPill } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { productExtras } from '../../demo/extras';
import { variantId } from '../../demo/fixtures';
import { track } from '../../lib/analytics';
import { useSession } from '../../store/session';
import { useCheckoutEnabled } from '../orders/api';
import { useQuickAdd } from '../orders/parts';
import { SaveButton } from '../social/SocialButtons';

export interface TileProduct {
  id: string;
  title: string;
  titleTa: string | null;
  fromPricePaise: number;
  hasOptions: boolean;
  inStock: boolean;
  photo: Image | null;
  maker?: { handle: string; businessName: string; verified: boolean };
}

/**
 * Grid card: photo with rating and heart, title, "By maker ✓", price and Add. Two per row.
 * Add puts a one-option product straight in the bag; products with options open their page.
 */
export const ProductTile = memo(function ProductTile({
  item,
  width,
  position,
  source,
}: {
  item: TileProduct;
  width: number;
  position: number;
  source: 'feed' | 'search' | 'saved' | 'product';
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const checkout = useCheckoutEnabled();
  const quick = useQuickAdd();
  const extras = productExtras(item.id);
  const title = language === 'ta' ? item.titleTa || item.title : item.title;
  const price = formatPaise(item.fromPricePaise);
  const priceLabel = item.hasOptions ? t('catalog.from', { price }) : price;
  const quickVariant =
    extras && !item.hasOptions ? variantId(extras.key, extras.variants[0]!.key) : null;
  const busy = quickVariant !== null && quick.pending === quickVariant;
  const open = () => {
    track('feed_item_opened', {
      product_id: item.id,
      position,
      source: source === 'saved' || source === 'product' ? 'feed' : source,
    });
    router.push(`/p/${item.id}`);
  };

  return (
    <View
      style={{
        width,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.surfaceRaised,
        borderWidth: 1,
        borderColor: theme.colors.line,
        overflow: 'hidden',
        ...theme.shadowCard,
        shadowOpacity: theme.scheme === 'dark' ? 0 : 0.06,
      }}
    >
      <Press
        accessibilityRole="link"
        accessibilityLabel={[
          title,
          item.maker?.businessName,
          priceLabel,
          item.inStock ? null : t('catalog.soldOut'),
        ]
          .filter(Boolean)
          .join(', ')}
        onPress={open}
        haptic={false}
      >
        {/* The labels are placed on the photo, not on the whole card. */}
        <View testID="tile-photo">
          <XImage image={item.photo} aspectRatio={1.08} accessibilityLabel={title} />
          {extras ? (
            <View style={{ position: 'absolute', top: 8, left: 8 }} pointerEvents="none">
              <RatingPill rating={extras.rating} count={extras.reviews} />
            </View>
          ) : null}
          {!item.inStock ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                bottom: 8,
                left: 8,
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: 999,
                backgroundColor: theme.colors.coralSoft,
              }}
            >
              <Text variant="caption" color="critical">
                {t('catalog.soldOut')}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ padding: theme.space[3], paddingBottom: theme.space[1], gap: 2 }}>
          <Text variant="label" numberOfLines={2} style={{ minHeight: 40 }}>
            {title}
          </Text>
          {item.maker ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text variant="caption" color="inkMuted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {t('v.by', { name: item.maker.businessName })}
              </Text>
              {item.maker.verified ? <VerifiedIcon size={14} color={theme.colors.sage} /> : null}
            </View>
          ) : null}
        </View>
      </Press>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingLeft: theme.space[3],
          paddingRight: theme.space[2],
          paddingBottom: theme.space[2],
          gap: theme.space[1],
        }}
      >
        <View style={{ flexShrink: 1 }}>
          {item.hasOptions ? (
            <Text variant="caption" color="inkMuted" numberOfLines={1}>
              {t('catalog.from', { price: '' }).trim()}
            </Text>
          ) : null}
          <Text variant="price" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
            {price}
          </Text>
        </View>
        {checkout && item.inStock ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('v.addTitle', { title })}
            disabled={busy}
            onPress={() => (quickVariant ? quick.add(item.id, quickVariant) : open())}
            style={({ pressed }) => ({
              minHeight: 48,
              justifyContent: 'center',
              transform: [{ scale: pressed ? 0.94 : 1 }],
            })}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 12,
                height: 34,
                borderRadius: 999,
                borderWidth: 1.5,
                borderColor: theme.colors.brand,
              }}
            >
              {busy ? (
                <ActivityIndicator size="small" color={theme.colors.brand} />
              ) : (
                <ShoppingCart size={15} strokeWidth={2} color={theme.colors.brand} />
              )}
              <Text
                variant="caption"
                color="brand"
                style={{ fontFamily: 'HindMadurai_600SemiBold' }}
              >
                {t('v.add')}
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      {/* Sibling of the photo link so screen readers reach it on its own. */}
      <View style={{ position: 'absolute', top: 2, right: 2 }}>
        <SaveButton
          productId={item.id}
          title={title}
          source={source === 'product' ? 'feed' : source}
          overlay
        />
      </View>
    </View>
  );
});

/** Lays tiles out two per row with a fixed gap. */
export function TileGrid({
  items,
  width,
  source,
}: {
  items: TileProduct[];
  width: number;
  source: 'feed' | 'search' | 'saved' | 'product';
}) {
  const theme = useTheme();
  const gap = theme.space[3];
  const tile = Math.floor((width - gap) / 2);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {items.map((item, i) => (
        <ProductTile key={item.id} item={item} width={tile} position={i} source={source} />
      ))}
    </View>
  );
}
