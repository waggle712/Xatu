import { formatPaise, type ProductCard, type SellerProductCard } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { ChevronRight } from 'lucide-react-native';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { Divider } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { uuidv4 } from '../../lib/uuid';
import { StatusPill } from './parts';
import { StockSheet } from './StockSheet';
import { useProductTitle } from './useProductTitle';

export function startNewProduct() {
  router.push(`/shop/product/${uuidv4()}?new=1`);
}

function priceLine(p: Pick<ProductCard, 'fromPricePaise' | 'hasOptions'>, t: TFunction) {
  if (p.fromPricePaise <= 0) return '';
  const price = formatPaise(p.fromPricePaise);
  return p.hasOptions ? t('catalog.from', { price }) : price;
}

/** The maker's products as rows: photo, name, price and whether buyers can see and buy it. */
export function SellerProductList({ products }: { products: SellerProductCard[] }) {
  const title = useProductTitle();
  const [counting, setCounting] = useState<SellerProductCard | null>(null);
  return (
    <>
      {products.map((p, i) => (
        <Fragment key={p.id}>
          {i > 0 ? <Divider /> : null}
          <SellerRow product={p} title={title(p)} onStock={() => setCounting(p)} />
        </Fragment>
      ))}
      {counting ? <StockSheet product={counting} onClose={() => setCounting(null)} /> : null}
    </>
  );
}

function SellerRow({
  product,
  title,
  onStock,
}: {
  product: SellerProductCard;
  title: string;
  onStock: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  // Large text needs the whole row: the button then stands under the words.
  const large = useWindowDimensions().fontScale >= 1.4;
  const label = title || t('catalog.untitled');
  const price = priceLine(product, t);
  // A draft without a price has no stock yet either: that is not "sold out".
  const none = !!price && !product.madeToOrder && product.totalStock === 0;
  const stock = product.madeToOrder
    ? t('catalog.status.custom')
    : none
      ? t('catalog.soldOut')
      : price
        ? t('catalog.inStock', { count: product.totalStock })
        : null;
  // Counted pieces only: made-to-order has none, and an archived product is not for sale.
  const countable = !!price && !product.madeToOrder && product.status !== 'archived';
  const open = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, t(`catalog.status.${product.status}`), price, stock]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push(`/shop/product/${product.id}`)}
      style={({ pressed }) => ({
        flex: large ? undefined : 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingLeft: theme.space[3],
        paddingRight: countable && !large ? 0 : theme.space[3],
        paddingVertical: theme.space[3],
        backgroundColor: pressed ? theme.colors.surface : 'transparent',
      })}
    >
      <View style={{ width: 72 }}>
        <XImage
          image={product.photo}
          aspectRatio={1}
          borderRadius={theme.radius.sm}
          accessibilityLabel=""
        />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600} numberOfLines={2}>
          {label}
        </Text>
        {price ? <Text variant="heading">{price}</Text> : null}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            columnGap: theme.space[2],
            rowGap: 2,
          }}
        >
          <StatusPill status={product.status} />
          {stock ? (
            <Text variant="caption" color={none ? 'critical' : 'inkMuted'}>
              {stock}
            </Text>
          ) : null}
        </View>
      </View>
      {countable ? null : <ChevronRight size={20} color={theme.colors.inkMuted} />}
    </Pressable>
  );
  return (
    <View style={large ? undefined : { flexDirection: 'row', alignItems: 'center' }}>
      {open}
      {countable ? (
        <View
          style={{ paddingHorizontal: theme.space[3], paddingBottom: large ? theme.space[3] : 0 }}
        >
          <Button
            size="small"
            variant="secondary"
            label={t('catalog.stock.button')}
            accessibilityLabel={`${t('catalog.stock.title')}, ${label}`}
            onPress={onStock}
          />
        </View>
      ) : null}
    </View>
  );
}
