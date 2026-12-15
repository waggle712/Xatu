import { formatPaise, type OrderAgainItem } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { Card, SectionTitle } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { useOrderAgain, useReorder } from './reorder';

const CARD_WIDTH = 260;

/** "Order again": the latest completed order per maker, one tap back to checkout. */
export function OrderAgainRow({ source }: { source: 'home' | 'orders' }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const again = useOrderAgain();
  const reorder = useReorder(source);
  const items = again.data ?? [];
  if (items.length === 0) return null;
  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ paddingHorizontal: source === 'home' ? theme.space[4] : 0 }}>
        <SectionTitle title={t('reorder.title')} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{
          gap: theme.space[3],
          paddingHorizontal: source === 'home' ? theme.space[4] : 0,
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
    </View>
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
    <Card style={{ width: CARD_WIDTH, flexDirection: 'row', gap: theme.space[3] }}>
      <View style={{ width: 64 }}>
        <XImage image={item.photo} aspectRatio={1} accessibilityLabel={item.shop.businessName} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="label" numberOfLines={1}>
          {item.shop.businessName}
        </Text>
        <Text variant="caption" color="inkMuted" numberOfLines={2}>
          {item.summary}
        </Text>
        <Text variant="caption" color="inkMuted">
          {t('reorder.lastTime', { total: formatPaise(item.totalPaise) })}
        </Text>
        <Button
          label={t('reorder.cta')}
          variant="tonal"
          disabled={busy}
          accessibilityHint={t('reorder.hint')}
          onPress={onPress}
        />
      </View>
    </Card>
  );
}
