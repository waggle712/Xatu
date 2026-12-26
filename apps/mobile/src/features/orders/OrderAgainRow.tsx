import { formatPaise, type OrderAgainItem } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { Band, SectionTitle } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { useOrderAgain, useReorder } from './reorder';

const CARD_WIDTH = 280;

/** "Order again": the latest completed order per maker, one tap back to checkout. */
export function OrderAgainRow({ source }: { source: 'home' | 'orders' }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const again = useOrderAgain();
  const reorder = useReorder(source);
  const items = again.data ?? [];
  if (items.length === 0) return null;
  return (
    <Band style={{ gap: theme.space[3] }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <SectionTitle title={t('reorder.title')} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          gap: theme.space[3],
          paddingHorizontal: theme.space[4],
        }}
      >
        {items.map((o) => (
          <AgainCard
            key={o.orderId}
            item={o}
            busy={reorder.pending}
            onPress={() => reorder.run(o.orderId)}
          />
        ))}
      </ScrollView>
    </Band>
  );
}

function AgainCard({
  item,
  busy,
  onPress,
}: {
  item: OrderAgainItem;
  busy: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      style={{
        width: CARD_WIDTH,
        flexDirection: 'row',
        gap: theme.space[3],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <View style={{ width: 72 }}>
        <XImage image={item.photo} aspectRatio={1} accessibilityLabel={item.shop.businessName} />
      </View>
      <View style={{ flex: 1, gap: theme.space[1] }}>
        <Text variant="label" numberOfLines={2}>
          {item.summary}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {item.shop.businessName}
        </Text>
        <Text variant="caption" color="inkMuted">
          {t('reorder.lastTime', { total: formatPaise(item.totalPaise) })}
        </Text>
        <Button
          size="small"
          label={t('reorder.cta')}
          variant="secondary"
          disabled={busy}
          accessibilityHint={t('reorder.hint')}
          onPress={onPress}
        />
      </View>
    </View>
  );
}
