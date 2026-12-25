import { formatPaise, type PublicProduct } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import type { Buy } from '../orders/useBuy';

/** The sizes, flavours or weights to choose from. Nothing when there is only one. */
export function VariantPicker({ product, buy }: { product: PublicProduct; buy: Buy }) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (product.variants.length < 2) return null;
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="heading">{t('catalog.page.chooseOption')}</Text>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
        accessibilityRole="radiogroup"
      >
        {product.variants.map((v) => (
          <Option
            key={v.id}
            label={buy.optionLabel(v)}
            detail={formatPaise(v.pricePaise)}
            soldOut={!product.madeToOrder && v.stock <= 0}
            selected={v.id === buy.variant.id}
            onPress={() => buy.choose(v.id)}
          />
        ))}
      </View>
    </View>
  );
}

/** One size, flavour or weight, with its own price. */
function Option({
  label,
  detail,
  soldOut,
  selected,
  onPress,
}: {
  label: string;
  detail: string;
  soldOut: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={[label, detail, soldOut ? t('catalog.soldOut') : null]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      style={{
        minWidth: 92,
        minHeight: 56,
        justifyContent: 'center',
        paddingHorizontal: theme.space[3],
        paddingVertical: theme.space[2],
        borderRadius: theme.radius.md,
        borderWidth: 2,
        borderColor: selected ? theme.colors.brand : theme.colors.line,
        backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
      }}
    >
      <Text variant="label">{label}</Text>
      <Text variant="caption" color="inkMuted">
        {soldOut ? t('catalog.soldOut') : detail}
      </Text>
    </Pressable>
  );
}
