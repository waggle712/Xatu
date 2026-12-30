import { formatPaise, fromPrice, type PublicProduct } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import type { TFunction } from 'i18next';
import { router } from 'expo-router';
import { ChevronRight, ShoppingBag } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Skeleton } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { useSession } from '../../store/session';
import { usePublicProduct } from '../catalog/api';

/** What a conversation started from: the product itself, or a line about the product or reel. */
export function ContextCard({ context }: { context: { type: 'product' | 'reel'; id: string } }) {
  return context.type === 'product' ? <ProductContext id={context.id} /> : <Line reel />;
}

function ProductContext({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const product = usePublicProduct(id);
  const open = () => router.push(`/p/${id}` as never);
  if (product.isPending) return <Skeleton height={82} radius={theme.radius.md} />;
  // Taken off sale since, or it could not load: say what the chat is about all the same.
  if (!product.data) return <Line onPress={open} />;
  const p = product.data;
  const title = language === 'ta' ? p.titleTa || p.title : p.title;
  const amount = formatPaise(fromPrice(p.variants));
  const price = p.variants.length > 1 ? t('catalog.from', { price: amount }) : amount;
  const stock = stockLine(p, t);
  return (
    <Shell label={[title, price, stock].join(', ')} onPress={open}>
      <View style={{ width: 56 }}>
        <XImage
          image={p.photos[0] ?? null}
          aspectRatio={1}
          borderRadius={theme.radius.sm}
          accessibilityLabel=""
        />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="label" numberOfLines={2}>
          {title}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.space[2] }}>
          <Text variant="label" weight={700}>
            {price}
          </Text>
          <Text variant="label" weight={400} color="inkMuted">
            {stock}
          </Text>
        </View>
      </View>
      <ChevronRight size={20} color={theme.colors.inkMuted} />
    </Shell>
  );
}

function stockLine(p: PublicProduct, t: TFunction): string {
  if (p.madeToOrder) {
    return p.leadTimeDays
      ? t('catalog.madeToOrderDays', { count: p.leadTimeDays })
      : t('v.filter.making.to_order');
  }
  return p.variants.some((v) => v.stock > 0) ? t('v.filter.inStock') : t('catalog.soldOut');
}

function Line({ reel, onPress }: { reel?: boolean; onPress?: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const words = t(reel ? 'shopChat.aboutReel' : 'shopChat.aboutProduct');
  return (
    <Shell label={words} onPress={onPress}>
      <ShoppingBag size={22} color={theme.colors.brand} />
      <Text style={{ flex: 1 }}>{words}</Text>
    </Shell>
  );
}

function Shell({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress?: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={label}
      disabled={!onPress}
      onPress={onPress}
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      {children}
    </Pressable>
  );
}
