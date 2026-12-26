import { formatPaise, type ProductCard, type SellerProductCard } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import type { TFunction } from 'i18next';
import { ChevronRight } from 'lucide-react-native';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Divider } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { uuidv4 } from '../../lib/uuid';
import { StatusPill } from './parts';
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
  return products.map((p, i) => (
    <Fragment key={p.id}>
      {i > 0 ? <Divider /> : null}
      <SellerRow product={p} title={title(p)} />
    </Fragment>
  ));
}

function SellerRow({ product, title }: { product: SellerProductCard; title: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, t(`catalog.status.${product.status}`), price, stock]
        .filter(Boolean)
        .join(', ')}
      onPress={() => router.push(`/shop/product/${product.id}`)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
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
      <ChevronRight size={20} color={theme.colors.inkMuted} />
    </Pressable>
  );
}
