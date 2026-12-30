import { formatPaise, type Image, type RatingSummary } from '@xatu/shared';
import { Text, useTheme, VerifiedIcon } from '@xatu/ui';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Press, RatingPill, Skeleton, Tag } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { track } from '../../lib/analytics';
import { useSession } from '../../store/session';
import { useCheckoutEnabled } from '../orders/api';
import { useQuickAdd } from '../orders/parts';
import { SaveButton } from '../social/SocialButtons';
import { distanceText } from './distance';

export interface TileProduct {
  id: string;
  title: string;
  titleTa: string | null;
  fromPricePaise: number;
  hasOptions: boolean;
  inStock: boolean;
  madeToOrder?: boolean;
  leadTimeDays?: number | null;
  /** From the buyer's place; only in lists that are measured from it. */
  distanceKm?: number;
  photo: Image | null;
  maker?: { handle: string; businessName: string; verified: boolean };
  rating?: RatingSummary;
  /** Set only when Add needs no choice first; otherwise the tile has no Add. */
  quickAddVariantId?: string;
}

/** Shown before anything else gets a place between the products: three rows of two, two of three. */
export const FIRST_PRODUCTS = 6;

export type TileSource = 'feed' | 'search' | 'saved' | 'product';

/** What every way of showing a product needs: its words, how to open it, how to read it out. */
function useTile(item: TileProduct, position: number, source: TileSource) {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const title = language === 'ta' ? item.titleTa || item.title : item.title;
  const price = formatPaise(item.fromPricePaise);
  const priceLabel = item.hasOptions ? t('catalog.from', { price }) : price;
  // Only what the server says: a list that leaves it out gets no word about it.
  const stock =
    !item.inStock || item.madeToOrder === undefined
      ? null
      : item.madeToOrder
        ? t('v.filter.making.to_order')
        : t('v.filter.inStock');
  const ready =
    item.inStock && item.madeToOrder && item.leadTimeDays
      ? t('v.product.readyIn', { count: item.leadTimeDays })
      : null;
  const facts = [ready, item.distanceKm === undefined ? null : distanceText(item.distanceKm, t)]
    .filter(Boolean)
    .join(', ');
  return {
    title,
    priceLabel,
    stock,
    facts,
    label: [
      title,
      item.maker?.businessName,
      priceLabel,
      stock,
      facts,
      item.rating?.average
        ? t('a11y.rating', { rating: item.rating.average.toFixed(1), count: item.rating.count })
        : null,
      item.inStock ? null : t('catalog.soldOut'),
    ]
      .filter(Boolean)
      .join(', '),
    open: () => {
      track('feed_item_opened', {
        product_id: item.id,
        position,
        source: source === 'search' ? 'search' : 'feed',
      });
      router.push(`/p/${item.id}`);
    },
  };
}

function SoldOut() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingVertical: 5,
        alignItems: 'center',
        backgroundColor: theme.colors.scrim,
      }}
    >
      <Text variant="caption" weight={700} color="onPhoto" maxFontSizeMultiplier={1.4}>
        {t('catalog.soldOut')}
      </Text>
    </View>
  );
}

/** "Priya's Bakes ✓": every product is signed by the person who made it. */
export function MadeBy({ maker }: { maker: { businessName: string; verified: boolean } }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Text variant="caption" color="inkMuted" numberOfLines={1} style={{ flexShrink: 1 }}>
        {maker.businessName}
      </Text>
      {maker.verified ? <VerifiedIcon size={13} color={theme.colors.midnight} /> : null}
    </View>
  );
}

/**
 * A product card, the same everywhere: the photo with its stock on it, then price, name, maker,
 * days and distance. The heart and the one-tap Add sit on the photo as separate buttons, so screen
 * readers reach each on its own. Cards next to each other end at the same height.
 */
export const ProductTile = memo(function ProductTile({
  item,
  width,
  position,
  source,
  aspectRatio = 1,
}: {
  item: TileProduct;
  width: number;
  position: number;
  source: TileSource;
  /** Of the photo, width / height. */
  aspectRatio?: number;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const checkout = useCheckoutEnabled();
  const quick = useQuickAdd();
  const { title, priceLabel, stock, facts, label, open } = useTile(item, position, source);
  const variant = checkout && item.inStock ? item.quickAddVariantId : undefined;
  const busy = !!variant && quick.pending === variant;
  // Inside the card's line.
  const photoWidth = width - 2;
  const photoHeight = photoWidth / aspectRatio;

  return (
    <View
      style={{
        width,
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.surfaceRaised,
        overflow: 'hidden',
      }}
    >
      <Press accessibilityRole="link" accessibilityLabel={label} onPress={open} haptic={false}>
        {/* The labels are placed on the photo, not on the whole card. */}
        <View testID="tile-photo" style={{ height: photoHeight }}>
          <XImage
            image={item.photo}
            aspectRatio={aspectRatio}
            borderRadius={0}
            accessibilityLabel={title}
          />
          {!item.inStock ? <SoldOut /> : null}
          {stock ? (
            <View
              pointerEvents="none"
              style={{ position: 'absolute', left: 8, bottom: 8, right: variant ? 48 : 8 }}
            >
              <Tag label={stock} tone={item.madeToOrder ? 'midnight' : 'sage'} />
            </View>
          ) : null}
        </View>
        <View style={{ gap: 1, padding: 10 }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              columnGap: 6,
            }}
          >
            <Text variant="price">{priceLabel}</Text>
            {item.rating?.average ? (
              <RatingPill rating={item.rating.average} count={item.rating.count} overlay={false} />
            ) : null}
          </View>
          <Text variant="label" weight={500} numberOfLines={2}>
            {title}
          </Text>
          {item.maker ? <MadeBy maker={item.maker} /> : null}
          {facts ? (
            <Text variant="caption" color="inkMuted" numberOfLines={2}>
              {facts}
            </Text>
          ) : null}
        </View>
      </Press>
      <View style={{ position: 'absolute', top: 0, right: 0 }}>
        <SaveButton
          productId={item.id}
          title={title}
          source={source === 'product' ? 'feed' : source}
          overlay
        />
      </View>
      {variant ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('v.addTitle', { title })}
          accessibilityState={{ busy }}
          disabled={busy}
          onPress={() => quick.add(item.id, variant)}
          style={({ pressed }) => ({
            position: 'absolute',
            right: 0,
            top: photoHeight - 48,
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
            transform: [{ scale: pressed ? 0.92 : 1 }],
          })}
        >
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: theme.radius.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.colors.marigold,
            }}
          >
            {busy ? (
              <ActivityIndicator size="small" color={theme.colors.onMarigold} />
            ) : (
              <Plus size={20} strokeWidth={2.6} color={theme.colors.onMarigold} />
            )}
          </View>
        </Pressable>
      ) : null}
    </View>
  );
});

/** A product as a line: small photo, words beside it. For dense lists and suggestions. */
export const ProductRow = memo(function ProductRow({
  item,
  width,
  position,
  source,
  photo = 84,
}: {
  item: TileProduct;
  width?: number;
  position: number;
  source: TileSource;
  photo?: number;
}) {
  const theme = useTheme();
  const { title, priceLabel, label, open } = useTile(item, position, source);
  return (
    <Press
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={open}
      haptic={false}
      style={{ width, flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}
    >
      <View style={{ width: photo, borderRadius: theme.radius.sm, overflow: 'hidden' }}>
        <XImage image={item.photo} aspectRatio={1} borderRadius={0} accessibilityLabel="" />
        {!item.inStock ? <SoldOut /> : null}
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="label" weight={500} numberOfLines={2}>
          {title}
        </Text>
        {item.maker ? <MadeBy maker={item.maker} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
          <Text variant="price" style={{ fontSize: 15, lineHeight: 20 }}>
            {priceLabel}
          </Text>
          {item.rating?.average ? (
            <RatingPill rating={item.rating.average} overlay={false} />
          ) : null}
        </View>
      </View>
    </Press>
  );
});

/** Two per row (three on wide screens), the same room between rows as between columns. */
export function TileGrid({
  items,
  width,
  source,
}: {
  items: TileProduct[];
  width: number;
  source: TileSource;
}) {
  const { tile, gap } = gridSize(width);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {items.map((item, i) => (
        <ProductTile key={item.id} item={item} width={tile} position={i} source={source} />
      ))}
    </View>
  );
}

export function gridSize(width: number): { columns: number; tile: number; gap: number } {
  const gap = 12;
  const columns = width >= 560 ? 3 : 2;
  return { columns, gap, tile: Math.floor((width - gap * (columns - 1)) / columns) };
}

/** Blocks shaped like product tiles while a list loads. */
export function TileSkeletons({ width, count = 4 }: { width: number; count?: number }) {
  const theme = useTheme();
  const { tile, gap } = gridSize(width);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{
            width: tile,
            borderRadius: theme.radius.md,
            overflow: 'hidden',
            backgroundColor: theme.colors.surfaceRaised,
          }}
        >
          <Skeleton height={tile} radius={0} />
          <View style={{ padding: 10, gap: 8 }}>
            <Skeleton height={16} width="40%" />
            <Skeleton height={12} width="80%" />
            <Skeleton height={12} width="60%" />
          </View>
        </View>
      ))}
    </View>
  );
}
